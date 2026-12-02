/**
 * チャットから教材を作る（表示・実行環境に依存しない部分）。
 *
 * 流れ：学習者の頼み → AI が教材の案（定理・Lean・一手ごとの説明）を JSON で返す
 *      → Lean で検証（Node 側）→ 受理されたら、教材ページに足せる Lesson にする。
 * Lean が受理しなければ教材にしない。直すときは Lean のエラーを AI に渡してもう一度作らせる。
 * ゴールと仮定は Lean の出力、説明と数式は AI の提案（未検証）として扱う。
 */
import { joinLesson } from "./lesson.ts";
import type { Evidence, FigureContent, FormulaContent, FormulaFactor, LessonContent, ProofData, StepContent } from "./types.ts";

export interface GenStep {
  stepId: string;
  title: string;
  /** 紙の証明の一文（数式は $…$） */
  text: string;
  /** この手で見せる数式（TeX、$ なし）。なければ空 */
  tex: string;
  changed: string;
  why: string;
  syntax: string;
  hint: string;
}

/** 式のページの部品・道筋の行（AI の案） */
export interface GenFactor {
  id: string;
  /** 導出の段の名前（route のとき） */
  title: string;
  /** 導出の段の式の変形（一行に一歩。文か別行の式 TeX） */
  steps: { say: string; eq: string }[];
  /** 導出の段：ひとことで */
  summary: string;
  /** 関係する段・部品の id */
  refs: string[];
  expr: string;
  /** 式全体の TeX の中の、この部品の部分（無ければ空） */
  tex: string;
  means: string;
  /** なぜこの形か・なぜこの変形か（一行） */
  why: string;
  /** 途中の式変形（一行に一歩） */
  lines: string[];
  evidence: Evidence;
  /** Lean で証明した部品なら、その theorem の名前（無ければ空） */
  theorem: string;
  names: string[];
  explain: string;
  /** 数値で確認する部品の数表（var が空なら無し） */
  values: { var: string; at: number[]; rows: { label: string; expr: string }[] };
}

export interface GenFormula {
  title: string;
  statement: { ja: string; tex: string };
  /** なぜこの式か（問いの目次） */
  why: { id: string; q: string; a: string; points: string[]; refs: string[] }[];
  factors: GenFactor[];
  route: GenFactor[];
}

export interface LessonGen {
  /** 定理の教材か、式のページか（SKILL.md の「形を選ぶ」で決める） */
  kind: "theorem" | "formula";
  /** kind が formula のときの式のページ */
  formula: GenFormula | null;
  title: string;
  intro: string;
  learn: string[];
  statement: { ja: string; tex: string };
  /** 定理の名前（theorem の名前） */
  theoremName: string;
  /** 単体でコンパイルできる Lean のファイル。各手の前に -- @step <stepId> */
  lean: string;
  steps: GenStep[];
  checks: string[];
}

const FACTOR_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["id", "title", "steps", "summary", "refs", "expr", "tex", "means", "why", "lines", "evidence", "theorem", "names", "explain", "values"],
  properties: {
    id: { type: "string", description: "部品・段の id（英小文字・数字・ドット）" },
    title: { type: "string", description: "導出の段なら段の名前（例「QR 分解で三角行列にする」）。部品なら空文字" },
    steps: {
      type: "array",
      description: "導出の段なら式の変形を一行に一歩ずつ。say は一文（数式は $…$）、eq は別の行に出す式（TeX、$ なし）。どちらか一方は空文字でよい。部品なら空",
      items: { type: "object", additionalProperties: false, required: ["say", "eq"], properties: { say: { type: "string" }, eq: { type: "string" } } },
    },
    summary: { type: "string", description: "導出の段なら「ひとことで」の一文。部品なら空文字" },
    refs: { type: "array", items: { type: "string" }, description: "関係する段・部品の id" },
    expr: { type: "string", description: "一覧に出す短い式。道筋なら「= 2x + h」のような一行" },
    tex: { type: "string", description: "式全体の TeX の、この部品の部分（文字どおり一致）。無ければ空文字" },
    means: { type: "string", description: "何を表すか（一行）" },
    why: { type: "string", description: "なぜこの形か（部品）・なぜこの変形をするのか（道筋の行）を一行で" },
    lines: { type: "array", items: { type: "string" }, description: "途中の式変形を一行に一歩ずつ（TeX ではなく文字で。道筋の行には必ず書く）" },
    evidence: { type: "string", enum: ["proved", "sampled", "definition", "explained"], description: "確かさの印" },
    theorem: { type: "string", description: "proved なら、それを示す Lean の theorem の名前。ほかは空文字" },
    names: { type: "array", items: { type: "string" }, description: "definition なら Mathlib の名前" },
    explain: { type: "string", description: "行間を省かない説明（段落は改行で区切る。数式は $…$）。使う規則とその条件、なぜこの変形か、計算を飛ばさずに" },
    values: {
      type: "object",
      additionalProperties: false,
      required: ["var", "at", "rows"],
      description: "sampled なら数表（変数に値を入れて式を計算する）。ほかは var を空文字に",
      properties: {
        var: { type: "string" },
        at: { type: "array", items: { type: "number" } },
        rows: { type: "array", items: { type: "object", additionalProperties: false, required: ["label", "expr"], properties: { label: { type: "string" }, expr: { type: "string", description: "+ - * / ^ ( ) と sin cos exp log sqrt abs で書く式" } } } },
      },
    },
  },
} as const;

export const LESSON_GEN_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["kind", "formula", "title", "intro", "learn", "statement", "theoremName", "lean", "steps", "checks"],
  properties: {
    kind: { type: "string", enum: ["theorem", "formula"], description: "定理の教材か、式のページか" },
    formula: {
      type: ["object", "null"],
      additionalProperties: false,
      required: ["title", "statement", "why", "factors", "route"],
      description: "kind が formula のときの式のページ。theorem なら null",
      properties: {
        title: { type: "string" },
        statement: { type: "object", additionalProperties: false, required: ["ja", "tex"], properties: { ja: { type: "string" }, tex: { type: "string" } } },
        why: {
          type: "array",
          description: "なぜこの式か：問いを 3〜5 個（例「|S| の冪はどこから来るか」）。a は一言の答え、points は要点を一文ずつ、refs は答えにつながる導出の段の id",
          items: {
            type: "object",
            additionalProperties: false,
            required: ["id", "q", "a", "points", "refs"],
            properties: { id: { type: "string" }, q: { type: "string" }, a: { type: "string" }, points: { type: "array", items: { type: "string" } }, refs: { type: "array", items: { type: "string" } } },
          },
        },
        factors: { type: "array", items: FACTOR_SCHEMA },
        route: { type: "array", items: FACTOR_SCHEMA, description: "導出（ページの主軸）：作り方・定義からこの式まで、式変形で導く段。title・why（なぜこの段が要るか）・steps・summary を必ず書く。expr はその段で得る式" },
      },
    },
    title: { type: "string", description: "教材の題名（25 字以内）" },
    intro: { type: "string", description: "この教材で何をするか（2〜3 文）" },
    learn: { type: "array", items: { type: "string" }, description: "学ぶこと（2〜4 個、短く）" },
    statement: {
      type: "object",
      additionalProperties: false,
      required: ["ja", "tex"],
      properties: { ja: { type: "string", description: "定理を日本語で" }, tex: { type: "string", description: "定理の主張（TeX、$ なし）" } },
    },
    theoremName: { type: "string", description: "Lean の theorem の名前（英数字と _）" },
    lean: { type: "string", description: "単体でコンパイルできる Lean 4 のファイル全体" },
    steps: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["stepId", "title", "text", "tex", "changed", "why", "syntax", "hint"],
        properties: {
          stepId: { type: "string", description: "Lean の -- @step の id と同じ" },
          title: { type: "string", description: "この一手を紙の言葉で（20 字以内）" },
          text: { type: "string", description: "紙の証明の一文（数式は $…$）" },
          tex: { type: "string", description: "この手で見せる数式（TeX、$ なし）。不要なら空文字" },
          changed: { type: "string", description: "ゴールや仮定がどう変わるか" },
          why: { type: "string", description: "数学としてなぜ正当か" },
          syntax: { type: "string", description: "Lean の書き方の読み方" },
          hint: { type: "string", description: "答えを言わないヒント" },
        },
      },
    },
    checks: { type: "array", items: { type: "string" }, description: "確認の質問（2〜3 個。答えは書かない）" },
  },
} as const;

export const LESSON_GEN_SYSTEM = `あなたは、紙の数学は読めるが Lean 4 には不慣れな学習者のために、短い教材を作ります。
教材には 2 つの形があります。頼みを読んで kind を選びます（下の「教材の決まり」の「形を選ぶ」）。
- kind = "theorem"：一つの定理を、Lean の一手ずつ、紙の証明と対応させて読む。formula は null。
- kind = "formula"：式の意味を理解する。主軸は導出（route：作り方・定義からその式まで、式変形で導く段）。「なぜこの式か」は問いの目次（why）にして、答えを導出の段へつなぐ。式を部品に分け、確かさの印を付ける。Lean の定理は、確かめた段・部品の中に入れる。

守ること:
- 日本語で書く。定理は学習者の頼みに沿った、小さく本質的なもの（Lean で 4〜12 手）にする。
- lean は単体でコンパイルできる Lean 4（Mathlib）のファイル全体。1 行目は "import Mathlib"。
  kind = "theorem" なら定理は theorem <theoremName> を一つだけ。kind = "formula" なら、proved の部品・行ごとに小さな theorem を置いてよい（theoremName は主な一つ）。
  必要なら open や variable を使ってよい。
- 証明は by の後に一手ずつ書き、各手の直前の行に "-- @step <stepId>" を付ける（stepId は英小文字・数字・ドット、例 s1 s2 s3.left）。
  · で分けた枝の中の手にも付ける。印の無いタクティクを作らない。
- simp や aesop で一気に閉じない。学習者が紙の証明と対応させられる、意味のある一手に分ける（simp only [補題] は可）。
- sorry・admit・axiom・#eval・set_option・IO・unsafe・native_decide は使わない。
- steps は Lean の @step と同じ stepId を、同じ順で全部書く。
- text は、その一手に対応する紙の証明を省略せずに書く（2〜4 文、数式は $…$）。定義を開いた中身（例「像の定義より、ある x があって…」）、
  場合分けの見出し（(⊆) (⊇)、「x ∈ A の場合」）、最後の結論（「以上で…が示された」）まで書く。「明らか」「同様に」だけで済ませない。
  全部の手の text を順に読むと、教科書の証明として完結した文章になるようにする。
- 学習者に考えさせるため、checks（確認の質問）を 2〜3 個。答えは書かない。
- kind = "formula" では、statement に式全体を書き、部品の tex はその TeX の文字どおりの部分にする。proved の部品・行の theorem は lean の中の theorem の名前と同じにする。
  sampled の部品・行には values（数表）を付ける。数は書かず、式（expr）から計算させる。
- 返答は指定の JSON だけ。`;

/** 教材の決まり（SKILL.md の印の間）を足した、教材づくりの指示 */
export function lessonGenSystem(rules?: string): string {
  return rules?.trim() ? `${LESSON_GEN_SYSTEM}\n\n# 教材の決まり\n${rules.trim()}` : LESSON_GEN_SYSTEM;
}

/** SKILL.md から、アプリにも渡す「教材の決まり」の節を取り出す（印が無ければ空） */
export function extractLessonRules(skill: string): string {
  const m = skill.match(/<!-- lesson-rules:start -->([\s\S]*?)<!-- lesson-rules:end -->/);
  return m ? m[1]!.trim() : "";
}

export function buildLessonGenPrompt(topic: string, ctx: { currentLesson?: string; previous?: { lean: string; errors: string[] } }): string {
  return [
    `# 学習者の頼み`,
    topic,
    ...(ctx.currentLesson ? [``, `# いま学習者が読んでいる教材`, ctx.currentLesson] : []),
    ...(ctx.previous
      ? [
          ``,
          `# 前回の案は Lean が受理しなかった。エラーを直して、もう一度教材全体を返す`,
          `## 前回の Lean`,
          ctx.previous.lean,
          `## Lean のエラー`,
          ...ctx.previous.errors.map((e) => `- ${e}`),
        ]
      : []),
  ].join("\n");
}

const str = (v: unknown, max = 2000) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export function parseLessonGen(raw: unknown): LessonGen {
  const r = (raw ?? {}) as Record<string, unknown>;
  const lean = str(r.lean, 8000);
  if (!lean) throw new Error("教材の案に Lean がありません");
  const steps = Array.isArray(r.steps)
    ? (r.steps as Record<string, unknown>[])
        .filter((s) => s && typeof s.stepId === "string" && /^[a-z0-9][a-z0-9._-]*$/i.test(s.stepId))
        .map((s) => ({
          stepId: str(s.stepId, 40),
          title: str(s.title, 60) || str(s.stepId, 40),
          text: str(s.text),
          tex: str(s.tex, 400),
          changed: str(s.changed),
          why: str(s.why),
          syntax: str(s.syntax),
          hint: str(s.hint),
        }))
    : [];
  const st = (r.statement ?? {}) as Record<string, unknown>;
  const kind = r.kind === "formula" && r.formula && typeof r.formula === "object" ? "formula" : "theorem";
  return {
    kind,
    formula: kind === "formula" ? parseGenFormula(r.formula as Record<string, unknown>) : null,
    title: str(r.title, 60) || "チャットから作った教材",
    intro: str(r.intro),
    learn: Array.isArray(r.learn) ? r.learn.map((x) => str(x, 120)).filter(Boolean).slice(0, 5) : [],
    statement: { ja: str(st.ja, 300), tex: str(st.tex, 400) },
    theoremName: str(r.theoremName, 80).replace(/[^A-Za-z0-9_.']/g, "_") || "generated",
    lean,
    steps,
    checks: Array.isArray(r.checks) ? r.checks.map((x) => str(x, 300)).filter(Boolean).slice(0, 3) : [],
  };
}

const EVIDENCE: Evidence[] = ["proved", "sampled", "definition", "explained"];

function parseGenFactor(x: Record<string, unknown>, i: number, prefix: string): GenFactor {
  const v = (x.values ?? {}) as Record<string, unknown>;
  const rows = Array.isArray(v.rows) ? (v.rows as Record<string, unknown>[]).map((r) => ({ label: str(r?.label, 60), expr: str(r?.expr, 200) })).filter((r) => r.expr).slice(0, 4) : [];
  const at = Array.isArray(v.at) ? v.at.filter((n): n is number => typeof n === "number" && Number.isFinite(n)).slice(0, 8) : [];
  const id = str(x.id, 40).replace(/[^A-Za-z0-9._-]/g, "") || `${prefix}${i + 1}`;
  return {
    id: `${prefix}${id}`,
    expr: str(x.expr, 120) || id,
    tex: str(x.tex, 400),
    means: str(x.means, 300),
    title: str(x.title, 80),
    steps: Array.isArray(x.steps) ? (x.steps as Record<string, unknown>[]).map((l) => ({ say: str(l?.say, 400), eq: str(l?.eq, 400) })).filter((l) => l.say || l.eq).slice(0, 16) : [],
    summary: str(x.summary, 300),
    refs: Array.isArray(x.refs) ? x.refs.map((r) => str(r, 40)).filter(Boolean).slice(0, 6) : [],
    why: str(x.why, 300),
    lines: Array.isArray(x.lines) ? x.lines.map((l) => str(l, 160)).filter(Boolean).slice(0, 12) : [],
    evidence: EVIDENCE.includes(x.evidence as Evidence) ? (x.evidence as Evidence) : "explained",
    theorem: str(x.theorem, 80),
    names: Array.isArray(x.names) ? x.names.map((n) => str(n, 80)).filter(Boolean).slice(0, 6) : [],
    explain: str(x.explain),
    values: { var: str(v.var, 8).replace(/[^A-Za-z]/g, ""), at, rows },
  };
}

function parseGenFormula(f: Record<string, unknown>): GenFormula {
  const st = (f.statement ?? {}) as Record<string, unknown>;
  const list = (v: unknown, prefix: string) => (Array.isArray(v) ? (v as Record<string, unknown>[]).filter((x) => x && typeof x === "object").slice(0, 12).map((x, i) => parseGenFactor(x, i, prefix)) : []);
  const why = Array.isArray(f.why)
    ? (f.why as Record<string, unknown>[])
        .filter((q) => q && typeof q === "object")
        .map((q, i) => ({
          id: `q.${str(q.id, 30).replace(/[^A-Za-z0-9._-]/g, "") || i + 1}`,
          q: str(q.q, 200),
          a: str(q.a, 300),
          points: Array.isArray(q.points) ? q.points.map((p) => str(p, 400)).filter(Boolean).slice(0, 10) : [],
          refs: Array.isArray(q.refs) ? q.refs.map((r) => str(r, 40)).filter(Boolean) : [],
        }))
        .filter((q) => q.q && q.a)
        .slice(0, 6)
    : [];
  return { title: str(f.title, 60), statement: { ja: str(st.ja, 300), tex: str(st.tex, 600) }, why, factors: list(f.factors, "f."), route: list(f.route, "r.") };
}

/** 式のページの部品を教材の形に。theorem の名前は Lean の宣言に、数表は図にする */
function formulaFromGen(g: GenFormula, decls: string[], figures: FigureContent[]): FormulaContent {
  // AI の案の id は部品に "f."・段に "r." を付けて取り込んだので、refs もそれに合わせる（見つからない参照は捨てる）
  const ids = new Set([...g.factors, ...g.route].map((x) => x.id));
  const refId = (r: string) => [r, `f.${r}`, `r.${r}`].find((c) => ids.has(c));
  const declOf = (name: string) => (name ? decls.find((d) => d === name || d.endsWith(`.${name}`)) : undefined);
  const conv = (x: GenFactor): FormulaFactor => {
    const decl = declOf(x.theorem);
    const fig = x.values.var && x.values.at.length && x.values.rows.length ? `f.${x.id}` : undefined;
    if (fig) figures.push({ id: fig, kind: "values", var: x.values.var, at: x.values.at, rows: x.values.rows, caption: x.means });
    return {
      id: x.id,
      expr: x.expr,
      ...(x.tex && g.statement.tex.includes(x.tex) ? { tex: x.tex } : {}),
      means: x.means,
      ...(x.title ? { title: x.title } : {}),
      ...(x.steps.length ? { steps: x.steps.map((l) => ({ ...(l.say ? { say: l.say } : {}), ...(l.eq ? { eq: l.eq } : {}) })) } : {}),
      ...(x.summary ? { summary: x.summary } : {}),
      ...(x.refs.length ? { refs: x.refs.map(refId).filter((r): r is string => !!r) } : {}),
      ...(x.why ? { why: x.why } : {}),
      evidence: x.evidence,
      ...(x.explain ? { explain: x.explain } : {}),
      ...(x.lines.length ? { lines: x.lines } : {}),
      ...(decl ? { decls: [decl] } : {}),
      ...(x.names.length ? { names: x.names } : {}),
      ...(fig ? { figureIds: [fig] } : {}),
    };
  };
  return {
    id: "gen",
    title: g.title,
    statement: g.statement,
    ...(g.why.length ? { why: g.why.map((q) => ({ id: q.id, q: q.q, a: q.a, points: q.points, ...(q.refs.length ? { refs: q.refs.map(refId).filter((r): r is string => !!r) } : {}) })) } : {}),
    decls,
    factors: g.factors.map(conv),
    ...(g.route.length ? { route: g.route.map(conv) } : {}),
  };
}

/** Lean が受理した案から教材を作る（proof は Lean で処理した結果） */
export function lessonFromGen(id: string, gen: LessonGen, proof: ProofData, meta: { topic: string; createdAt: string; planId?: string; course?: string }): LessonContent {
  const byId = new Map(gen.steps.map((s) => [s.stepId, s]));
  const tex = proof.steps.flatMap((p) => {
    const g = byId.get(p.stepId);
    return g?.tex ? [{ id: `tex.${p.stepId}`, tex: g.tex }] : [];
  });
  const decls = [...new Set(proof.steps.map((s) => s.decl))];
  // 式のページ：部品と道筋。数表の図もここで作る（検査は validateLesson が受け持つ）
  const figures: FigureContent[] = [];
  const formula = gen.kind === "formula" && gen.formula ? formulaFromGen(gen.formula, decls, figures) : undefined;
  const formulaPart = formula ? { formulas: [formula], ...(figures.length ? { figures } : {}) } : {};
  /** 部の主張：式のページなら、その定理で証明した部品の式と言葉 */
  const partStatement = (d: string) => {
    const x = formula ? [...formula.factors, ...(formula.route ?? [])].find((y) => y.decls?.includes(d)) : undefined;
    return x ? { ja: x.means, tex: x.tex ?? x.expr } : gen.statement;
  };
  const steps: StepContent[] = proof.steps.map((p) => {
    const g = byId.get(p.stepId);
    const code = (proof.source.split("\n")[p.range.start.line - 1] ?? "").trim().replace(/^·\s*/, "");
    return {
      stepId: p.stepId,
      title: g?.title || code,
      text: g?.text ?? "",
      texIds: g?.tex ? [`tex.${p.stepId}`] : [],
      diagramRegions: [],
      changed: g?.changed || "（前後の状態を見比べてください）",
      why: g?.why ?? "",
      syntax: g?.syntax ?? "",
      hints: g?.hint ? [g.hint] : [],
    };
  });
  return {
    id,
    title: gen.title,
    order: 10_000,
    leanFile: `${id}.lean`,
    intro: `${gen.intro}（「${meta.topic}」から ${meta.createdAt.slice(0, 10)} に作った教材。説明と数式は AI の提案で未検証、ゴールと仮定は Lean の出力）`,
    course: meta.course ?? "チャットから作った教材",
    ...(meta.planId ? { planId: meta.planId } : {}),
    learn: gen.learn,
    prerequisites: [],
    minutes: Math.max(5, proof.steps.length * 2),
    parts: decls.map((d, i) => ({
      id: `p${i}`,
      decl: d,
      title: gen.title,
      statement: partStatement(d),
      notes: ["この教材の説明と数式は AI の提案（未検証）。ゴールと仮定は Lean の出力。", ...gen.checks.map((c) => `確認の質問：${c}`)],
    })),
    tex,
    diagram: { kind: "none" },
    steps,
    ...formulaPart,
  };
}

export function generatedLesson(content: LessonContent, proof: ProofData) {
  return { ...joinLesson(content, proof), generated: true };
}

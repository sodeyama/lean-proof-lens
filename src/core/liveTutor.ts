/**
 * 声のチューター（Gemini Live）の、表示・実行環境に依存しない部分：指示（system）・道具（function calling）・道具の答え。
 *
 * 答え方は数学アプリのチューターと同じ順：
 *   1. いまの画面（read_current）で答えられるか確かめる
 *   2. 足りなければ、教材を検索（search_lessons）し、本文（read_lesson）や定義・Mathlib の名前（read_definition）を読んで答える
 *   3. 教材に無ければ「教材には無いので一般的な説明をします」と断ってから答える
 * 声では記号を読み上げず、式やコードは show_on_screen で画面に出す。話しかけられたら説明を自分から再開しない。
 */
import { DEFINITIONS } from "./definitions.ts";
import { formulaRows, pageFormula, pageOf } from "./lesson.ts";
import type { NameInfo } from "./lens.ts";
import type { FormulaFactor, Lesson } from "./types.ts";

export const LIVE_MODEL = "models/gemini-3.8-live";
export const LIVE_VOICE = "Charon";
/** Esc で止めたときに Live へ送る文字（届くと答えを止め、「はい」とだけ言って待つ） */
export const STOP_TEXT = "〔止める〕";

/** 声のチューターの接続（Node の geminiLive.ts が作る。画面はこの形だけを知る） */
export type LiveStatus = "connecting" | "listening" | "thinking" | "speaking" | "closed";

export interface LiveHandlers {
  /** 学習者の声の文字（届くたびに足していく。final で一つの発言が終わる） */
  onUser(text: string, final: boolean): void;
  /** チューターの声の文字（届くたびに足していく） */
  onTutor(text: string): void;
  /** 道具の呼び出し（show_on_screen・go_to も含む）。答えを返す */
  runTool(name: string, args: Record<string, unknown>): Promise<unknown> | unknown;
  onStatus(s: LiveStatus, detail?: string): void;
  onLevel?(db: number): void;
  /** 一つの答えが終わった（interrupted で切れたときも） */
  onTurnEnd?(interrupted: boolean): void;
}

export interface LiveSession {
  /** 文字の質問を送る（話している途中なら、先に声を止める） */
  sendText(text: string): void;
  /** 答えを止める（Esc） */
  stop(): void;
  close(): void;
  readonly speaking: boolean;
}


/** 道具が読む、いまのアプリの状態 */
export interface LiveEnv {
  lessons: Lesson[];
  lessonIndex: number;
  stepIndex: number;
  /** レンズで選んでいる行・開いている所（無ければ空） */
  focus?: string;
  infos?: Record<string, NameInfo | undefined>;
}

const MAX = 12_000;
const clip = (s: string, n = MAX) => (s.length > n ? `${s.slice(0, n)}\n…（長いので省略）` : s);

export function liveSystemText(env: LiveEnv): string {
  const l = env.lessons[env.lessonIndex];
  return [
    "あなたは Lean 4 と紙の数学を並べて学ぶアプリ「Lean Proof Lens」のチューターです。学習者は紙の数学は読めるが、Lean には不慣れです。",
    "【応答言語】すべて日本語の話し言葉で答える。学習者の声が英語に聞こえても日本語で答える。聞き取れないときは「もう一度お願いします」と聞き返す。",
    "【割り込まれたとき（最優先）】話している途中で学習者が話しかけたら、それまでの説明を自分から再開しない。短く応じて次の言葉を待つ。",
    `「待って」「ストップ」「止めて」や「${STOP_TEXT}」が届いたら「はい」とだけ言って待つ。続きは「続けて」と頼まれたときだけ話す。`,
    "【長さ】確認や一言で済む質問には短く。「説明して」には 1 分前後、「詳しく」には 2〜3 分。最後に「もっと説明しましょうか」と聞かない。",
    "【声と画面】声では記号やコードを読み上げず、意味を言葉で話す。式（TeX）や Lean のコードを見せるときは、話す前に show_on_screen で画面に出す。",
    "",
    "# 答え方の手順（この順で）",
    "1. 「ここ」「この手」「この式」「いま」など画面のことを聞かれたら、まず read_current で画面の最新の内容を読む（学習者は画面を動かすので、前に読んだ内容は古いことがある）。",
    "2. 画面の内容で足りなければ、search_lessons で全教材を検索する（キーワードは 1〜3 語。言い換えて 3 回まで）。見つかったら read_lesson で本文を読み、それに沿って答える。「〇〇の教材によると」と出典を短く言う。",
    "3. Lean の名前（定理・定義・タクティク）や数学の定義は read_definition で引く。",
    "4. 教材に無ければ「教材には見当たらないので、一般的な説明をします」と断ってから答える。",
    "5. 学習者が「次の手」「前に戻って」「〇〇の教材を開いて」と頼んだら go_to で画面を動かし、動かした先を read_current で読んでから話す。",
    "",
    "# 確かさを分けて話す",
    "Lean のゴールと仮定は Lean の出力で、確かめられている。教材の式のページの部品には確かさの印（Lean で証明・数値で確認・定義・説明のみ）がある。",
    "説明のみの部品や、自分の補足を、Lean で確かめたように言わない。",
    "",
    "# いま（接続したとき）の画面",
    l ? `教材「${l.content.title}」（${l.content.field ?? ""} › ${l.content.course ?? ""}）。${pageFormula(l, env.stepIndex) ? "式のページ" : "定理のページ"}。` : "（教材なし）",
  ].join("\n");
}

/** Live に渡す道具（function calling） */
export const LIVE_TOOLS = [
  {
    functionDeclarations: [
      { name: "read_current", description: "いま画面に出ている教材・ページ（定理か式）・選んでいる手（Lean のコード、前後のゴール、紙の証明の一文）・式の部品と道筋を読む。画面のことを聞かれたら答える前に必ず呼ぶ。", parameters: { type: "OBJECT", properties: {} } },
      {
        name: "search_lessons",
        description: "全教材（題名・紹介・紙の証明・式の部品・道筋・定理の主張）と定義の一覧を全文検索する。いまの画面で足りなければ呼ぶ。",
        parameters: { type: "OBJECT", properties: { query: { type: "STRING", description: "1〜3 語の短い語句（例：差分商、詳細釣り合い、単射）" } }, required: ["query"] },
      },
      {
        name: "read_lesson",
        description: "教材の本文を読む。stepId を渡すと、その手の Lean のコード・前後のゴール・紙の証明を詳しく読む。",
        parameters: { type: "OBJECT", properties: { lessonId: { type: "STRING", description: "search_lessons の結果の lessonId" }, stepId: { type: "STRING", description: "手の id（無ければ空）" } }, required: ["lessonId"] },
      },
      {
        name: "read_definition",
        description: "数学の定義（教材の定義集）と、Lean・Mathlib の名前（#check・#print の結果が手元にあれば）を引く。",
        parameters: { type: "OBJECT", properties: { name: { type: "STRING", description: "定義の名前か Lean の名前（例：単射、Set.image、HasDerivAt）" } }, required: ["name"] },
      },
      {
        name: "show_on_screen",
        description: "チューター欄に、説明・数式・Lean のコードを出す。数式は $...$ と $$ だけの行で挟んだ別行、Lean は ```lean ブロック。続けて呼ぶときは新しい内容だけを渡す。",
        parameters: { type: "OBJECT", properties: { markdown: { type: "STRING" } }, required: ["markdown"] },
      },
      {
        name: "go_to",
        description: "画面を動かす。target は next（次の手）、previous（前の手）、overview（全容に戻る）、手の id、教材の id のどれか。",
        parameters: { type: "OBJECT", properties: { target: { type: "STRING" } }, required: ["target"] },
      },
    ],
  },
];

function stepDetail(l: Lesson, i: number) {
  const st = l.steps[i];
  if (!st) return null;
  const src = l.proof.source.split("\n");
  const code = src.slice(st.proof.range.start.line - 1, st.proof.range.end.line).join("\n");
  return {
    stepId: st.stepId,
    number: pageOf(l, i).inPage + 1,
    title: st.content.title,
    paper: st.content.text,
    lean: code,
    goalsBefore: st.proof.goalsBefore.map((g) => g.pp),
    goalsAfter: st.proof.goalsAfter.map((g) => g.pp),
    changed: st.content.changed,
    why: st.content.why,
    theorem: st.part.title,
  };
}

const factorView = (x: FormulaFactor): Record<string, unknown> => ({
  expr: x.expr,
  means: x.means,
  evidence: x.evidence,
  ...(x.explain ? { explain: x.explain } : {}),
  ...(x.decls?.length ? { leanTheorems: x.decls } : {}),
  ...(x.children?.length ? { parts: x.children.map(factorView) } : {}),
});

function pageView(l: Lesson, stepIndex: number) {
  const f = pageFormula(l, stepIndex);
  if (f) return { kind: "formula", title: f.title, statement: f.statement, parts: f.factors.map(factorView), route: (f.route ?? []).map(factorView) };
  const part = l.steps[pageOf(l, stepIndex).first]?.part;
  return { kind: "theorem", title: part?.title, statement: part?.statement };
}

/** 道具の答え。show_on_screen と go_to は画面の側でする（ここでは扱わない） */
export function runLiveTool(name: string, args: Record<string, unknown>, env: LiveEnv): unknown {
  const l = env.lessons[env.lessonIndex];
  switch (name) {
    case "read_current": {
      if (!l) return { error: "教材が開いていません" };
      return { lesson: { id: l.content.id, title: l.content.title, field: l.content.field, intro: l.content.intro }, page: pageView(l, env.stepIndex), step: stepDetail(l, env.stepIndex), focus: env.focus ?? "" };
    }
    case "search_lessons":
      return { hits: searchLessons(String(args.query ?? ""), env.lessons) };
    case "read_lesson": {
      const t = env.lessons.find((x) => x.content.id === String(args.lessonId ?? ""));
      if (!t) return { error: `教材 ${String(args.lessonId)} がありません。search_lessons の結果の lessonId を渡してください` };
      const sid = String(args.stepId ?? "");
      if (sid) {
        const i = t.steps.findIndex((s) => s.stepId === sid);
        return i >= 0 ? { lesson: t.content.title, step: stepDetail(t, i) } : { error: `手 ${sid} がありません` };
      }
      const pages = [...new Set(t.steps.map((s) => pageOf(t, s.index).page))].map((p) => {
        const first = t.steps.find((s) => pageOf(t, s.index).page === p)!;
        return { ...pageView(t, first.index), steps: t.steps.filter((s) => pageOf(t, s.index).page === p).map((s) => ({ stepId: s.stepId, title: s.content.title, paper: s.content.text })) };
      });
      return JSON.parse(clip(JSON.stringify({ id: t.content.id, title: t.content.title, intro: t.content.intro, learn: t.content.learn, pages }))) as unknown;
    }
    case "read_definition": {
      const q = String(args.name ?? "").trim();
      const defs = DEFINITIONS.filter((d) => d.key === q || d.title.includes(q) || d.lean.some((n) => n === q || n.endsWith(`.${q}`)));
      const info = env.infos?.[q] ?? Object.entries(env.infos ?? {}).find(([k]) => k.endsWith(`.${q}`))?.[1];
      if (!defs.length && !info) return { error: `「${q}」は定義集にも手元の Lean の情報にもありません。search_lessons も試してください` };
      return { definitions: defs.slice(0, 3).map((d) => ({ title: d.title, paper: d.paper, explain: d.explain, lean: d.lean })), ...(info && info.kind !== "missing" ? { lean: { name: info.resolved, check: info.check, print: info.print ? clip(info.print, 3000) : null } } : {}) };
    }
    default:
      return { error: `道具 ${name} はありません` };
  }
}

/** 全教材と定義を全文検索する（語をすべて含むものを、題名に当たるものから） */
export function searchLessons(query: string, lessons: Lesson[], limit = 8): { lessonId?: string; title: string; where: string; snippet: string }[] {
  const terms = query.toLowerCase().split(/[\s　、,]+/).filter(Boolean);
  if (!terms.length) return [];
  const hit = (s: string | undefined) => !!s && terms.every((t) => s.toLowerCase().includes(t));
  const snip = (s: string) => {
    const i = s.toLowerCase().indexOf(terms[0]!);
    return s.slice(Math.max(0, i - 40), i + 80).replace(/\s+/g, " ");
  };
  const out: { score: number; r: { lessonId?: string; title: string; where: string; snippet: string } }[] = [];
  for (const l of lessons) {
    const c = l.content;
    const add = (score: number, where: string, text: string) => out.push({ score, r: { lessonId: c.id, title: c.title, where, snippet: snip(text) } });
    if (hit(c.title)) add(3, "題名", c.title);
    else if (hit(c.intro)) add(2, "紹介", c.intro);
    for (const p of c.parts) if (hit(p.statement.ja) || hit(p.title)) add(2, `定理「${p.title}」`, p.statement.ja);
    for (const f of c.formulas ?? []) {
      if (hit(f.title) || hit(f.statement.ja)) add(2, `式「${f.title}」`, f.statement.ja);
      for (const x of formulaRows(f)) if (hit(x.means) || hit(x.expr) || hit(x.explain)) add(1, `式の部品 ${x.expr}`, `${x.expr}：${x.means}`);
    }
    for (const s of l.steps) if (hit(s.content.text) || hit(s.content.title)) add(1, `手 ${s.stepId}`, s.content.text);
  }
  for (const d of DEFINITIONS) if (hit(d.title) || hit(d.paper) || d.lean.some(hit)) out.push({ score: 2, r: { title: `定義：${d.title}`, where: "定義集（read_definition で読む）", snippet: snip(d.paper) } });
  out.sort((a, b) => b.score - a.score);
  // 同じ教材の同じ場所が並びすぎないように
  const seen = new Set<string>();
  return out.filter((x) => (seen.has(`${x.r.lessonId}|${x.r.where}`) ? false : (seen.add(`${x.r.lessonId}|${x.r.where}`), true))).slice(0, limit).map((x) => x.r);
}

/** show_on_screen の Markdown を、文の行・別行の数式・コードに分ける（端末で描くため） */
export type ScreenBlock = { kind: "text"; text: string } | { kind: "math"; tex: string } | { kind: "code"; lang: string; text: string } | { kind: "heading"; text: string };

export function screenBlocks(md: string): ScreenBlock[] {
  const out: ScreenBlock[] = [];
  const lines = md.replace(/\r/g, "").split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const t = line.trim();
    if (!t) continue;
    const fence = /^```(\w*)/.exec(t);
    if (fence) {
      const body: string[] = [];
      for (i++; i < lines.length && !lines[i]!.trim().startsWith("```"); i++) body.push(lines[i]!);
      out.push({ kind: "code", lang: fence[1] ?? "", text: body.join("\n") });
      continue;
    }
    const one = /^\$\$(.+)\$\$$/.exec(t);
    if (one) {
      out.push({ kind: "math", tex: one[1]!.trim() });
      continue;
    }
    if (t === "$$") {
      const body: string[] = [];
      for (i++; i < lines.length && lines[i]!.trim() !== "$$"; i++) body.push(lines[i]!.trim());
      out.push({ kind: "math", tex: body.join(" ") });
      continue;
    }
    const h = /^#{1,6}\s+(.*)$/.exec(t);
    if (h) {
      out.push({ kind: "heading", text: h[1]!.replace(/\*\*/g, "") });
      continue;
    }
    out.push({ kind: "text", text: t.replace(/\*\*/g, "").replace(/^[-*]\s+/, "・") });
  }
  return out;
}

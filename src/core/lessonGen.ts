/**
 * チャットから教材を作る（表示・実行環境に依存しない部分）。
 *
 * 流れ：学習者の頼み → AI が教材の案（定理・Lean・一手ごとの説明）を JSON で返す
 *      → Lean で検証（Node 側）→ 受理されたら、教材ページに足せる Lesson にする。
 * Lean が受理しなければ教材にしない。直すときは Lean のエラーを AI に渡してもう一度作らせる。
 * ゴールと仮定は Lean の出力、説明と数式は AI の提案（未検証）として扱う。
 */
import { joinLesson } from "./lesson.ts";
import type { LessonContent, ProofData, StepContent } from "./types.ts";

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

export interface LessonGen {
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

export const LESSON_GEN_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title", "intro", "learn", "statement", "theoremName", "lean", "steps", "checks"],
  properties: {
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
教材は「一つの定理を、Lean の一手ずつ、紙の証明と対応させて読む」ものです。

守ること:
- 日本語で書く。定理は学習者の頼みに沿った、小さく本質的なもの（Lean で 4〜12 手）にする。
- lean は単体でコンパイルできる Lean 4（Mathlib）のファイル全体。1 行目は "import Mathlib"。
  定理は theorem <theoremName> を一つだけ。必要なら open や variable を使ってよい。
- 証明は by の後に一手ずつ書き、各手の直前の行に "-- @step <stepId>" を付ける（stepId は英小文字・数字・ドット、例 s1 s2 s3.left）。
  · で分けた枝の中の手にも付ける。印の無いタクティクを作らない。
- simp や aesop で一気に閉じない。学習者が紙の証明と対応させられる、意味のある一手に分ける（simp only [補題] は可）。
- sorry・admit・axiom・#eval・set_option・IO・unsafe・native_decide は使わない。
- steps は Lean の @step と同じ stepId を、同じ順で全部書く。
- text は、その一手に対応する紙の証明を省略せずに書く（2〜4 文、数式は $…$）。定義を開いた中身（例「像の定義より、ある x があって…」）、
  場合分けの見出し（(⊆) (⊇)、「x ∈ A の場合」）、最後の結論（「以上で…が示された」）まで書く。「明らか」「同様に」だけで済ませない。
  全部の手の text を順に読むと、教科書の証明として完結した文章になるようにする。
- 学習者に考えさせるため、checks（確認の質問）を 2〜3 個。答えは書かない。
- 返答は指定の JSON だけ。`;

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
  return {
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

/** Lean が受理した案から教材を作る（proof は Lean で処理した結果） */
export function lessonFromGen(id: string, gen: LessonGen, proof: ProofData, meta: { topic: string; createdAt: string; planId?: string; course?: string }): LessonContent {
  const byId = new Map(gen.steps.map((s) => [s.stepId, s]));
  const tex = proof.steps.flatMap((p) => {
    const g = byId.get(p.stepId);
    return g?.tex ? [{ id: `tex.${p.stepId}`, tex: g.tex }] : [];
  });
  const decls = [...new Set(proof.steps.map((s) => s.decl))];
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
      statement: gen.statement,
      notes: ["この教材の説明と数式は AI の提案（未検証）。ゴールと仮定は Lean の出力。", ...gen.checks.map((c) => `確認の質問：${c}`)],
    })),
    tex,
    diagram: { kind: "none" },
    steps,
  };
}

export function generatedLesson(content: LessonContent, proof: ProofData) {
  return { ...joinLesson(content, proof), generated: true };
}

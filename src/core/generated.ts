/**
 * チューターが提案した Lean の例を、検証してから教材の形にする（表示・実行環境に依存しない部分）。
 *
 * - 実行前の検査（危ない命令・sorry などを拒否）は checkGeneratedLean
 * - Lean で処理した結果（ProofData）から、閲覧できる教材 Lesson を作るのは makeGeneratedLesson
 * ゴールと仮定は Lean の出力、数式と説明は AI の提案（未検証）として分けて持つ。
 */
import { stripCommentsAndStrings } from "./proofData.ts";
import type { GeneratedLean } from "./tutor.ts";
import type { Lesson, LessonContent, ProofData, StepContent } from "./types.ts";

const DENY: { re: RegExp; why: string }[] = [
  { re: /#eval|#exit|#run|run_cmd|run_tac|run_elab|run_meta/, why: "コードを実行する命令" },
  { re: /\b(elab|macro|macro_rules|syntax|elab_rules|initialize|builtin_initialize|declare_syntax_cat)\b/, why: "構文や初期化の拡張" },
  { re: /\bunsafe\b|implemented_by|@\[extern|\bIO\b|System\./, why: "外部の実行や unsafe" },
  { re: /\bset_option\b|\battribute\b/, why: "設定や属性の変更" },
  { re: /\bsorry\b|\badmit\b|^\s*axiom\b|native_decide/m, why: "未完の証明や独自の公理" },
];

export function checkGeneratedLean(code: string): { ok: true; code: string } | { ok: false; reason: string } {
  if (code.length > 8000) return { ok: false, reason: "コードが長すぎます" };
  const stripped = stripCommentsAndStrings(code);
  for (const d of DENY) if (d.re.test(stripped)) return { ok: false, reason: `使えない命令を含みます（${d.why}）` };
  const imports = stripped.split("\n").filter((l) => /^\s*import\b/.test(l));
  for (const l of imports) {
    if (!/^\s*import\s+Mathlib(\.[A-Za-z0-9_]+)*\s*$/.test(l)) return { ok: false, reason: `Mathlib 以外の import は使えません: ${l.trim()}` };
  }
  if (!/\b(theorem|lemma|example)\b/.test(stripped)) return { ok: false, reason: "theorem か example がありません" };
  return { ok: true, code: imports.length > 0 ? code : `import Mathlib\n\n${code}` };
}

function firstLineOf(source: string, line: number): string {
  return (source.split("\n")[line - 1] ?? "").trim();
}

export function makeGeneratedLesson(
  id: string,
  proof: ProofData,
  gen: GeneratedLean,
  meta: { title: string; question: string },
): Lesson {
  const notes = new Map(gen.stepNotes.map((n) => [n.stepId, n]));
  const decls = [...new Set(proof.steps.map((s) => s.decl))];
  const texList = gen.stepNotes.filter((n) => n.tex).map((n) => ({ id: `tex.${n.stepId}`, tex: n.tex }));
  const steps: StepContent[] = proof.steps.map((s) => {
    const n = notes.get(s.stepId);
    const code = firstLineOf(proof.source, s.range.start.line);
    return {
      stepId: s.stepId,
      title: code.replace(/^·\s*/, ""),
      text: n?.note ?? "",
      texIds: n?.tex ? [`tex.${s.stepId}`] : [],
      diagramRegions: [],
      changed: "（Lean の前後の状態を見比べてください）",
      why: n?.note ?? "",
      syntax: "",
      hints: [],
    };
  });
  const content: LessonContent = {
    id,
    title: meta.title,
    order: 1000,
    leanFile: proof.lessonFile,
    intro: `チューターが「${meta.question}」に応じて作った例。目的: ${gen.purpose}`,
    parts: decls.map((d, i) => ({
      id: `p${i}`,
      decl: d,
      title: d.split(".").pop() ?? d,
      statement: { ja: gen.purpose, tex: "" },
      notes: ["数式と説明は AI の提案で未検証。ゴールと仮定は Lean の出力。"],
    })),
    tex: texList,
    diagram: { kind: "none" },
    steps,
  };
  const joined = proof.steps.map((p, index) => {
    const c = steps[index]!;
    return {
      index,
      stepId: p.stepId,
      part: content.parts.find((pp) => pp.decl === p.decl)!,
      content: c,
      proof: p,
      tex: texList.filter((t) => c.texIds.includes(t.id)),
    };
  });
  return {
    content,
    proof,
    steps: joined,
    warnings: proof.report.verified ? [] : [`Lean の検証に失敗: ${proof.report.problems.join(" / ")}`],
    generated: true,
  };
}

/**
 * 手で書いた教材（数式・図・日本語）と、Lean のビルドから作った証明データを stepId で結合する。
 * 対応が崩れていれば（stepId の過不足、存在しない TeX 断片・図の領域）エラーにする。
 */
import type { JoinedStep, Lesson, LessonContent, LessonPart, ProofData, VennRegion } from "./types.ts";

export const VENN_REGIONS: VennRegion[] = ["outside", "a", "b", "ab"];

export function diagramRegionIds(content: LessonContent): string[] {
  const d = content.diagram;
  if (d.kind === "venn") return [...VENN_REGIONS];
  if (d.kind === "bars") {
    const zones = d.edges.slice(0, -1).map((_, i) => `zone${i}`);
    const bounds = d.edges.map((e) => `edge:${e}`);
    return [...zones, ...bounds];
  }
  return [];
}

export function validateLesson(content: LessonContent, proof: ProofData): string[] {
  const errors: string[] = [];
  const proofIds = new Set(proof.steps.map((s) => s.stepId));
  const contentIds = new Set(content.steps.map((s) => s.stepId));
  const texIds = new Set(content.tex.map((t) => t.id));
  const regions = new Set(diagramRegionIds(content));
  const decls = new Set(content.parts.map((p) => p.decl));
  for (const s of content.steps) {
    if (!proofIds.has(s.stepId)) errors.push(`教材の ${s.stepId} が Lean 側にない`);
    for (const t of s.texIds) if (!texIds.has(t)) errors.push(`${s.stepId}: TeX 断片 ${t} がない`);
    for (const r of [...s.diagramRegions, ...(s.point ? [s.point] : [])]) {
      if (!regions.has(r)) errors.push(`${s.stepId}: 図の領域 ${r} がない`);
    }
  }
  for (const p of proof.steps) {
    if (!contentIds.has(p.stepId)) errors.push(`Lean 側の ${p.stepId} に教材の説明がない`);
    if (!decls.has(p.decl)) errors.push(`${p.stepId}: 宣言 ${p.decl} に対応する部（parts）がない`);
  }
  return errors;
}

export function joinLesson(content: LessonContent, proof: ProofData): Lesson {
  const errors = validateLesson(content, proof);
  if (errors.length > 0) throw new Error(`教材と証明データが対応していません:\n- ${errors.join("\n- ")}`);
  const byId = new Map(content.steps.map((s) => [s.stepId, s]));
  const texById = new Map(content.tex.map((t) => [t.id, t]));
  const partByDecl = new Map<string, LessonPart>(content.parts.map((p) => [p.decl, p]));
  // 並びは Lean のソース順（教科書の順もこれに合わせて書く）
  const steps: JoinedStep[] = proof.steps.map((p, index) => {
    const c = byId.get(p.stepId)!;
    return {
      index,
      stepId: p.stepId,
      part: partByDecl.get(p.decl)!,
      content: c,
      proof: p,
      tex: c.texIds.map((id) => texById.get(id)!),
    };
  });
  const warnings: string[] = [];
  if (!proof.report.verified) warnings.push(`Lean の検証に失敗しています: ${proof.report.problems.join(" / ")}`);
  return { content, proof, steps, warnings, generated: false };
}

/** Lean の行 → その行を含む手（最も狭いもの）。なければ null */
export function stepAtLine(lesson: Lesson, line: number): JoinedStep | null {
  let best: JoinedStep | null = null;
  for (const s of lesson.steps) {
    const r = s.proof.range;
    if (r.start.line <= line && line <= r.end.line) {
      if (!best || r.end.line - r.start.line < best.proof.range.end.line - best.proof.range.start.line) best = s;
    }
  }
  return best;
}

/** TeX 断片 ID → 手 */
export function stepsForTex(lesson: Lesson, texId: string): JoinedStep[] {
  return lesson.steps.filter((s) => s.content.texIds.includes(texId));
}

export function findStep(lesson: Lesson, stepId: string): JoinedStep | undefined {
  return lesson.steps.find((s) => s.stepId === stepId);
}

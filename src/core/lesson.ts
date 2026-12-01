/**
 * 手で書いた教材（数式・図・日本語）と、Lean のビルドから作った証明データを stepId で結合する。
 * 対応が崩れていれば（stepId の過不足、存在しない TeX 断片・図の領域）エラーにする。
 */
import type { JoinedStep, Lesson, LessonContent, LessonPart, ProofData, VennRegion } from "./types.ts";
import { compileExpr } from "./expr.ts";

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
  // 図：参照する id があること、外部を読みに行かないこと
  const figIds = new Set((content.figures ?? []).map((f) => f.id));
  for (const ref of [...content.parts.flatMap((p) => p.figureIds ?? []), ...content.steps.flatMap((s) => s.figureIds ?? [])]) {
    if (!figIds.has(ref)) errors.push(`図 ${ref} が figures にない`);
  }
  for (const f of content.figures ?? []) {
    if (f.kind === "svg" && /<script|<foreignObject|<image|href\s*=\s*["'](?!#)/i.test(f.svg)) errors.push(`図 ${f.id} は外部の参照や script を含む`);
    // 関数のグラフ・点列の式が読めること
    const exprs = f.kind === "function" ? [...f.curves.map((c) => c.expr), ...(f.shade ? [f.shade.expr] : [])] : f.kind === "sequence" && f.expr ? [f.expr] : [];
    for (const e of exprs) {
      try {
        compileExpr(e, f.kind === "sequence" ? "n" : "x");
      } catch (err) {
        errors.push(`図 ${f.id}：${(err as Error).message}`);
      }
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

/** 1 ページ 1 定理：その手が何番目の定理（ページ）の、何手目か。番号はどれも 0 始まり */
export interface PagePosition {
  page: number;
  pages: number;
  /** ページの中で何手目か */
  inPage: number;
  /** ページの手の数 */
  count: number;
  /** ページの最初と最後の手（教材全体の番号） */
  first: number;
  last: number;
}

/** 教材の定理（宣言）を、Lean のソースに出てくる順に並べたもの */
export function pageDecls(lesson: Lesson): string[] {
  return [...new Set(lesson.steps.map((s) => s.proof.decl))];
}

export function pageOf(lesson: Lesson, stepIndex: number): PagePosition {
  const decls = pageDecls(lesson);
  const step = lesson.steps[Math.max(0, Math.min(lesson.steps.length - 1, stepIndex))]!;
  const same = lesson.steps.filter((s) => s.proof.decl === step.proof.decl);
  return {
    page: decls.indexOf(step.proof.decl),
    pages: decls.length,
    inPage: same.findIndex((s) => s.index === step.index),
    count: same.length,
    first: same[0]!.index,
    last: same.at(-1)!.index,
  };
}

/** page 番目（0 始まり）の定理の最初の手 */
export function pageFirstStep(lesson: Lesson, page: number): JoinedStep | undefined {
  const decl = pageDecls(lesson)[page];
  return decl === undefined ? undefined : lesson.steps.find((s) => s.proof.decl === decl);
}

/** 「定理 2/3：題名」。定理が 1 つだけの教材なら題名だけ */
export function pageLabel(lesson: Lesson, stepIndex: number): string {
  const p = pageOf(lesson, stepIndex);
  const title = lesson.steps[p.first]!.part.title;
  return p.pages > 1 ? `定理 ${p.page + 1}/${p.pages}：${title}` : `定理：${title}`;
}

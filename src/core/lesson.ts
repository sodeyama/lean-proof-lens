/**
 * 手で書いた教材（数式・図・日本語）と、Lean のビルドから作った証明データを stepId で結合する。
 * 対応が崩れていれば（stepId の過不足、存在しない TeX 断片・図の領域）エラーにする。
 */
import type { FormulaContent, FormulaFactor, JoinedStep, Lesson, LessonContent, LessonPart, ProofData, VennRegion } from "./types.ts";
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
  const formulaFigs = (content.formulas ?? []).flatMap((f) => [...(f.figureIds ?? []), ...allFactors(f).flatMap((x) => x.figureIds ?? [])]);
  for (const ref of [...content.parts.flatMap((p) => p.figureIds ?? []), ...content.steps.flatMap((s) => s.figureIds ?? []), ...formulaFigs]) {
    if (!figIds.has(ref)) errors.push(`図 ${ref} が figures にない`);
  }
  for (const f of content.figures ?? []) {
    if (f.kind === "svg" && /<script|<foreignObject|<image|href\s*=\s*["'](?!#)/i.test(f.svg)) errors.push(`図 ${f.id} は外部の参照や script を含む`);
    // 関数のグラフ・点列の式が読めること
    const exprs = f.kind === "function" ? [...f.curves.map((c) => c.expr), ...(f.shade ? [f.shade.expr] : [])] : f.kind === "sequence" && f.expr ? [f.expr] : f.kind === "values" ? f.rows.map((r) => r.expr) : f.kind === "mcmc" ? [f.target] : [];
    for (const e of exprs) {
      try {
        compileExpr(e, f.kind === "sequence" ? "n" : f.kind === "values" ? f.var : "x");
      } catch (err) {
        errors.push(`図 ${f.id}：${(err as Error).message}`);
      }
    }
  }
  // 式のページ：宣言が parts にあり、手を持ち、1 つの式にだけ属すること。部品の TeX が式の中にあること
  const inFormula = new Set<string>();
  for (const f of content.formulas ?? []) {
    if (f.decls.length === 0) errors.push(`式 ${f.id}：decls が空（Lean の宣言が少なくとも 1 つ要る）`);
    for (const d of f.decls) {
      if (!decls.has(d)) errors.push(`式 ${f.id}：宣言 ${d} が parts にない`);
      if (!proof.steps.some((s) => s.decl === d)) errors.push(`式 ${f.id}：宣言 ${d} に手がない`);
      if (inFormula.has(d)) errors.push(`式 ${f.id}：宣言 ${d} が別の式にも入っている`);
      inFormula.add(d);
    }
    // 主軸は導出の段。なぜこの式か（問い）と部品はそこへつなぐ。行間を省かない
    if (!f.route?.length) errors.push(`式 ${f.id}：導出の段（route）が無い`);
    for (const x of f.route ?? []) {
      if (!x.title || !x.why || !x.steps?.length || !x.summary) errors.push(`式 ${f.id}：導出の段 ${x.id} に title・why・steps・summary のどれかが無い`);
      for (const l of x.steps ?? []) if (!l.say && !l.eq) errors.push(`式 ${f.id}：導出の段 ${x.id} の式の変形に空の行がある`);
    }
    if (!Array.isArray(f.why) || f.why.length < 2 || f.why.some((q) => typeof q !== "object" || !q.q || !q.a || !q.points?.length)) errors.push(`式 ${f.id}：なぜこの式か（why）は、問い・一言の答え・要点のそろった問いを 2 つ以上`);
    for (const x of f.factors) if (!x.why) errors.push(`式 ${f.id}：部品 ${x.id} の why（なぜこの形か）が無い`);
    const known = new Set(formulaRows(f).map((x) => x.id));
    for (const x of formulaRows(f)) for (const r of x.refs ?? []) if (!known.has(r)) errors.push(`式 ${f.id}：${x.id} の refs ${r} が無い`);
    const ids = new Set<string>();
    for (const x of allFactors(f)) {
      if (ids.has(x.id)) errors.push(`式 ${f.id}：部品の id ${x.id} が重なっている`);
      ids.add(x.id);
      if (x.tex !== undefined && !f.statement.tex.includes(x.tex)) errors.push(`式 ${f.id}：部品 ${x.id} の tex が式の中に無い`);
      for (const d of x.decls ?? []) if (!f.decls.includes(d)) errors.push(`式 ${f.id}：部品 ${x.id} の宣言 ${d} が式の decls に無い`);
      if (x.evidence === "proved" && !(x.decls ?? []).length) errors.push(`式 ${f.id}：部品 ${x.id} は「Lean で証明」なのに decls が無い`);
      if (x.evidence === "sampled" && !(x.figureIds ?? []).length) errors.push(`式 ${f.id}：部品 ${x.id} は「数値で確認」なのに図が無い`);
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

/** 式のページの全容の行：導出の段（主軸）→ なぜこの式か（問い）→ 部品の表 */
export function formulaRows(f: FormulaContent): FormulaFactor[] {
  const questions: FormulaFactor[] = (f.why ?? []).map((q) => ({ id: q.id, expr: q.q, means: q.a, evidence: "explained", refs: q.refs, role: "question", explain: q.points.join("\n") }));
  return [...(f.route ?? []).map((x) => ({ ...x, role: "step" as const })), ...questions, ...f.factors.map((x) => ({ ...x, role: "part" as const }))];
}

/** 式の部品を、入れ子も含めて上から順に */
export function allFactors(f: FormulaContent): FormulaFactor[] {
  const out: FormulaFactor[] = [];
  const rec = (xs: FormulaFactor[]) => xs.forEach((x) => (out.push(x), rec(x.children ?? [])));
  rec(formulaRows(f));
  return out;
}

/** その宣言をまとめている式のページ */
export function formulaOfDecl(content: LessonContent, decl: string): FormulaContent | undefined {
  return content.formulas?.find((f) => f.decls.includes(decl));
}

/** ページの見出し：式のページなら "formula:<id>"、定理なら宣言の名前 */
function pageKey(lesson: Lesson, decl: string): string {
  const f = formulaOfDecl(lesson.content, decl);
  return f ? `formula:${f.id}` : decl;
}

/** 教材のページ（定理か式）を、Lean のソースに出てくる順に並べたもの */
export function pageDecls(lesson: Lesson): string[] {
  return [...new Set(lesson.steps.map((s) => pageKey(lesson, s.proof.decl)))];
}

/** その手のページが式のページなら、その式 */
export function pageFormula(lesson: Lesson, stepIndex: number): FormulaContent | undefined {
  const step = lesson.steps[Math.max(0, Math.min(lesson.steps.length - 1, stepIndex))];
  return step ? formulaOfDecl(lesson.content, step.proof.decl) : undefined;
}

/** 式の中の部品（id で引く） */
export function findFactor(f: FormulaContent, id: string): FormulaFactor | undefined {
  return allFactors(f).find((x) => x.id === id);
}

export function pageOf(lesson: Lesson, stepIndex: number): PagePosition {
  const decls = pageDecls(lesson);
  const step = lesson.steps[Math.max(0, Math.min(lesson.steps.length - 1, stepIndex))]!;
  const key = pageKey(lesson, step.proof.decl);
  const same = lesson.steps.filter((s) => pageKey(lesson, s.proof.decl) === key);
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
  const key = pageDecls(lesson)[page];
  return key === undefined ? undefined : lesson.steps.find((s) => pageKey(lesson, s.proof.decl) === key);
}

/** 「定理 2/3：題名」。定理が 1 つだけの教材なら題名だけ */
export function pageLabel(lesson: Lesson, stepIndex: number): string {
  const p = pageOf(lesson, stepIndex);
  const f = pageFormula(lesson, stepIndex);
  const title = f?.title ?? lesson.steps[p.first]!.part.title;
  const word = f ? "式" : "定理";
  return p.pages > 1 ? `${word} ${p.page + 1}/${p.pages}：${title}` : `${word}：${title}`;
}

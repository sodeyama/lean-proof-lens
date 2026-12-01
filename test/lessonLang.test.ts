/**
 * 英語版の教材（content/lessons/<id>/lesson.en.json）は、日本語版と同じ骨組み（id・Lean の宣言・stepId・TeX 断片 ID・図）を持ち、
 * 文に日本語が残っていないこと。LPL_LANG=en で読み込めること。
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { LessonContent } from "../src/core/types.ts";
import { LESSONS_DIR } from "../src/node/paths.ts";
import { loadLessons, lessonLang, readLessonContents } from "../src/node/lessons.ts";
import { allFactors } from "../src/core/lesson.ts";

const ids = readdirSync(LESSONS_DIR).filter((d) => existsSync(join(LESSONS_DIR, d, "lesson.en.json")));
const read = (id: string, f: string) => JSON.parse(readFileSync(join(LESSONS_DIR, id, f), "utf8")) as LessonContent;
const JA = /[぀-ヿ㐀-鿿！-｠]/u;

function strings(v: unknown, path = ""): [string, string][] {
  if (typeof v === "string") return [[path, v]];
  if (Array.isArray(v)) return v.flatMap((x, i) => strings(x, `${path}[${i}]`));
  if (v && typeof v === "object") return Object.entries(v).flatMap(([k, x]) => strings(x, `${path}.${k}`));
  return [];
}

describe("英語版の教材", () => {
  it("公開の教材にはすべて英語版がある", () => {
    const all = readdirSync(LESSONS_DIR).filter((d) => existsSync(join(LESSONS_DIR, d, "lesson.json")));
    expect(all.filter((d) => !ids.includes(d))).toEqual([]);
  });

  it.each(ids)("%s：日本語版と同じ骨組み", (id) => {
    const ja = read(id, "lesson.json");
    const en = read(id, "lesson.en.json");
    expect(en.id).toBe(ja.id);
    expect(en.order).toBe(ja.order);
    expect(en.leanFile).toBe(ja.leanFile);
    expect(en.prerequisites ?? []).toEqual(ja.prerequisites ?? []);
    expect(en.minutes).toBe(ja.minutes);
    expect(en.parts.map((p) => [p.id, p.decl])).toEqual(ja.parts.map((p) => [p.id, p.decl]));
    expect(en.tex.map((t) => t.id)).toEqual(ja.tex.map((t) => t.id));
    expect(en.steps.map((s) => [s.stepId, s.texIds, s.diagramRegions])).toEqual(ja.steps.map((s) => [s.stepId, s.texIds, s.diagramRegions]));
    expect(en.steps.map((s) => s.hints.length)).toEqual(ja.steps.map((s) => s.hints.length));
    // 図：同じ図（説明だけ訳す）を、同じ定理・同じ手から参照する
    const figSkeleton = (c: typeof ja) => (c.figures ?? []).map(({ caption: _c, ...rest }) => rest);
    expect(figSkeleton(en)).toEqual(figSkeleton(ja));
    expect(en.parts.map((p) => p.figureIds ?? [])).toEqual(ja.parts.map((p) => p.figureIds ?? []));
    expect(en.steps.map((s) => s.figureIds ?? [])).toEqual(ja.steps.map((s) => s.figureIds ?? []));
    const { note: _n1, ...dEn } = en.diagram as unknown as Record<string, unknown>;
    const { note: _n2, ...dJa } = ja.diagram as unknown as Record<string, unknown>;
    expect(dEn).toEqual(dJa);
    // 式の lens：同じ式・同じ部品（id・TeX・確かさ・宣言・名前・図）
    const formulas = (c: typeof ja) =>
      (c.formulas ?? []).map((f) => ({ id: f.id, tex: f.statement.tex, decls: f.decls, figureIds: f.figureIds ?? [], factors: allFactors(f).map((x) => [x.id, x.tex ?? "", x.evidence, x.decls ?? [], x.names ?? [], x.figureIds ?? []]) }));
    expect(formulas(en)).toEqual(formulas(ja));
  });

  it.each(ids)("%s：英語版の文に日本語が残っていない", (id) => {
    const left = strings(read(id, "lesson.en.json")).filter(([, s]) => JA.test(s));
    expect(left).toEqual([]);
  });

  it("LPL_LANG=en で英語版を読み、無ければ日本語", () => {
    expect(lessonLang({ LPL_LANG: "en" })).toBe("en");
    expect(lessonLang({})).toBe("ja");
    const en = readLessonContents(LESSONS_DIR, "en");
    if (ids.length > 0) expect(en.find((l) => l.id === ids[0])!.title).toBe(read(ids[0]!, "lesson.en.json").title);
    const prev = process.env.LPL_LANG;
    process.env.LPL_LANG = "en";
    try {
      const { lessons, errors } = loadLessons();
      expect(errors).toEqual([]);
      expect(lessons.length).toBeGreaterThan(0);
    } finally {
      if (prev === undefined) delete process.env.LPL_LANG;
      else process.env.LPL_LANG = prev;
    }
  });
});

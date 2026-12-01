import { describe, expect, it } from "vitest";
import { DEFINITIONS } from "../src/core/definitions.ts";
import { contentFigure, definitionFigure, nameFigure, partFigures, stepFigure, type Figure } from "../src/core/figures.ts";
import { createFigureRenderer } from "../src/node/figureImages.ts";
import { lesson, lessons } from "./helpers.ts";

const defFigures = DEFINITIONS.map((d) => definitionFigure(d.key)).filter((f): f is Figure => f !== null);
const nameFigures = ["Iio", "Set.Iic", "Ico", "upperBounds", "IsGreatest", "lowerBounds"].map((n) => nameFigure(n)!);
const all: Figure[] = [
  ...defFigures,
  ...nameFigures,
  ...lessons().flatMap((l) => l.steps.map((s) => stepFigure(l, s.index)).filter((f): f is Figure => f !== null)),
  ...lessons().flatMap((l) => (l.content.figures ?? []).map((f) => contentFigure(l.content.id, f))),
];

describe("図（SVG）", () => {
  it("定義の図・名前の図・手の図・教材の図がそろっている", () => {
    expect(defFigures.length).toBeGreaterThanOrEqual(15);
    expect(nameFigures.every(Boolean)).toBe(true);
    expect(stepFigure(lesson("de-morgan"), 0)?.key).toMatch(/^venn:/);
    expect(stepFigure(lesson("speed-zones"), 0)?.key).toMatch(/^bars:/);
    expect(stepFigure(lesson("ball-open"), 0)).toBeNull(); // 図の無い教材
    // どの公開の教材にも、全容の定理の下に出す図がある（教材のデータで持つ）
    const pub = lessons().filter((l) => !l.content.leanFile.includes("/Private/")); // 手元だけの教材（.gitignore）は対象外
    for (const l of pub) expect(l.content.parts.some((p) => partFigures(l, p.id).length > 0), l.content.id).toBe(true);
    expect(nameFigure("le_antisymm")).toBeNull();
  });

  it("どの図も SVG として閉じていて、数値が壊れていない。説明が付いている", () => {
    for (const f of all) {
      expect(f.svg.startsWith("<svg ")).toBe(true);
      expect(f.svg.endsWith("</svg>")).toBe(true);
      expect(f.svg).not.toMatch(/undefined|NaN/);
      expect(f.caption.length).toBeGreaterThan(0);
    }
  });

  it("図の中の ID（マスク・切り抜き・矢印）は、違う図どうしで重ならない（同じ画面に並んでも混ざらない）", () => {
    const owner = new Map<string, string>();
    for (const f of all) {
      for (const m of f.svg.matchAll(/\bid="([^"]+)"/g)) {
        const prev = owner.get(m[1]!);
        if (prev && prev !== f.key) expect(`${m[1]} は ${prev} と ${f.key} で重なる`).toBe("");
        owner.set(m[1]!, f.key);
      }
    }
  });

  it("resvg で PNG にできる（同じ図は二度描かない）", () => {
    const render = createFigureRenderer();
    expect(render).toBeDefined();
    for (const f of [...defFigures.slice(0, 4), nameFigures[0]!, stepFigure(lesson("de-morgan"), 0)!]) {
      const b64 = render!(f.svg, f.w * 2);
      expect(b64).toBeTruthy();
      expect(Buffer.from(b64!, "base64").subarray(1, 4).toString()).toBe("PNG");
    }
    const f = defFigures[0]!;
    expect(render!(f.svg, f.w * 2)).toBe(render!(f.svg, f.w * 2));
  }, 20000);
});

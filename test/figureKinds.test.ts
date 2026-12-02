import { describe, expect, it } from "vitest";
import { compileExpr } from "../src/core/expr.ts";
import { FIGURE_GALLERY } from "../src/core/figureGallery.ts";
import { contentFigure } from "../src/core/figures.ts";
import { logGamma, pdf, sampler } from "../src/core/figureKinds.ts";
import { validateLesson } from "../src/core/lesson.ts";
import type { FigureSpec } from "../src/core/types.ts";
import { createFigureRenderer } from "../src/node/figureImages.ts";
import { lesson } from "./helpers.ts";

const KINDS: FigureSpec["kind"][] = ["venn3", "numberline", "map", "hasse", "balls", "graph", "function", "sequence", "density", "histogram", "scatter", "boxplot", "simulation", "values", "linmap", "mcmc", "bartlett", "jacobian"];

describe("図の部品（種類と数値で描く）", () => {
  it("見本は、部品の全種類をそろえている", () => {
    expect([...new Set(FIGURE_GALLERY.map((f) => f.kind))].sort()).toEqual([...KINDS].sort());
  });

  it("どの見本も SVG になり、数値が壊れず、PNG にできる", () => {
    const render = createFigureRenderer()!;
    for (const f of FIGURE_GALLERY) {
      const fig = contentFigure("gallery", f);
      expect(fig.svg.startsWith("<svg "), f.id).toBe(true);
      expect(fig.svg, f.id).not.toMatch(/undefined|NaN|Infinity/);
      expect(Buffer.from(render(fig.svg, fig.w * 2)!, "base64").subarray(1, 4).toString(), f.id).toBe("PNG");
    }
  }, 30000);

  it("式の計算器：四則・累乗・関数・定数を計算し、使えない語や余りは拒む（eval しない）", () => {
    expect(compileExpr("x^2 + 2*x + 1")(3)).toBe(16);
    expect(compileExpr("-x^2")(3)).toBe(-9);
    expect(compileExpr("2^3^2")(0)).toBe(512); // 右結合
    expect(compileExpr("sin(pi/2) + exp(0) + sqrt(4) + abs(-1)")(0)).toBeCloseTo(5);
    expect(compileExpr("1/n", "n")(4)).toBe(0.25);
    expect(() => compileExpr("process.exit(1)")).toThrow();
    expect(() => compileExpr("x +")).toThrow();
    expect(() => compileExpr("(x")).toThrow();
    expect(() => compileExpr("x y")).toThrow();
  });

  it("教材の読み込みで、読めない式の図を見つける", () => {
    const l = lesson("de-morgan");
    const bad = { ...l.content, figures: [{ id: "bad", caption: "c", kind: "function" as const, x: [0, 1] as [number, number], curves: [{ expr: "require(1)" }] }] };
    expect(validateLesson(bad, l.proof).some((e) => e.includes("図 bad"))).toBe(true);
  });

  it("密度：カイ二乗・ガンマは全体の積分が 1。Γ は既知の値に合う", () => {
    expect(Math.exp(logGamma(5))).toBeCloseTo(24, 6);
    expect(Math.exp(logGamma(0.5))).toBeCloseTo(Math.sqrt(Math.PI), 6);
    for (const d of [{ family: "chisq" as const, params: [5] }, { family: "gamma" as const, params: [2.5, 0.7] }]) {
      const f = pdf(d);
      let area = 0;
      for (let x = 0.0005; x < 80; x += 0.001) area += f(x) * 0.001;
      expect(area, d.family).toBeCloseTo(1, 2);
    }
  });

  it("乱数：種が同じなら同じ列。カイ二乗の標本の平均は自由度に近い", () => {
    const a = sampler({ family: "normal", params: [0, 1] }, 5);
    const b = sampler({ family: "normal", params: [0, 1] }, 5);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
    const c = sampler({ family: "chisq", params: [5] }, 9);
    let m = 0;
    for (let i = 0; i < 20000; i++) m += c() / 20000;
    expect(m).toBeGreaterThan(4.8);
    expect(m).toBeLessThan(5.2);
  });

  it("数表は式を計算して埋め、MCMC は種が同じなら同じ図", () => {
    const vals = FIGURE_GALLERY.find((f) => f.kind === "values")!;
    const svg = contentFigure("gallery", vals).svg;
    for (const v of ["3", "2.5", "2.1", "2.01", "2.001"]) expect(svg).toContain(`>${v}<`);
    const mc = FIGURE_GALLERY.find((f) => f.kind === "mcmc")!;
    expect(contentFigure("gallery", mc).svg).toBe(contentFigure("gallery", mc).svg);
    expect(contentFigure("gallery", mc).svg).toMatch(/accept \d+%/);
  });

  it("乱数の図は、同じ数値なら毎回同じ SVG", () => {
    const g = FIGURE_GALLERY.find((f) => f.kind === "simulation")!;
    expect(contentFigure("gallery", g).svg).toBe(contentFigure("gallery", g).svg);
  });
});

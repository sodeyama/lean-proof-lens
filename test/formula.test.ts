/**
 * 式の lens：教材の検査（部品の TeX が式の中にあること、確かさの印に見合う中身があること）と、画面（部品に色が付くこと、印）
 */
import { describe, expect, it } from "vitest";
import { validateLesson } from "../src/core/lesson.ts";
import type { LessonContent } from "../src/core/types.ts";
import { highlightTex, lensLines } from "../src/tui/lensPane.ts";
import { lesson, lessons } from "./helpers.ts";
import { initialState } from "../src/core/state.ts";

const text = (ls: { text: string }[][]) => ls.map((l) => l.map((s) => s.text).join("")).join("\n");

describe("式の lens：教材の検査", () => {
  const w = lesson("wishart");
  const clone = () => JSON.parse(JSON.stringify(w.content)) as LessonContent;

  it("ウィシャートの教材は検査を通る", () => {
    expect(validateLesson(w.content, w.proof)).toEqual([]);
  });

  it("部品の TeX が式に無い・証明の印なのに宣言が無い・乱数の印なのに図が無い・宣言が parts に無いと、エラー", () => {
    const c = clone();
    const fs = c.formulas![0]!.factors;
    fs.find((x) => x.id === "w.det")!.tex = "|T|";
    delete fs.find((x) => x.id === "w.exp")!.decls;
    delete fs.find((x) => x.id === "w.mean")!.figureIds;
    c.formulas![0]!.decls.push("LeanProofLens.Wishart.nope");
    const errs = validateLesson(c, w.proof).join("\n");
    expect(errs).toMatch(/w\.det の tex が式の中に無い/);
    expect(errs).toMatch(/w\.exp は「Lean で証明」なのに decls が無い/);
    expect(errs).toMatch(/w\.mean は「数値で確認」なのに図が無い/);
    expect(errs).toMatch(/宣言 LeanProofLens\.Wishart\.nope が parts にない/);
  });
});

describe("式の lens：画面", () => {
  const all = lessons();
  const w = lesson("wishart");
  const ctx = { lessons: all, lesson: w, infos: {} };
  const f = w.content.formulas![0]!;
  const state = { ...initialState(all.indexOf(w)), stepIndex: 0, showTexSource: true };

  it("選んだ部品の TeX に色を付ける（式に無ければそのまま）", () => {
    const x = f.factors.find((y) => y.id === "w.det")!;
    expect(highlightTex(f.statement.tex, x)).toContain(`\\textcolor{#f5c451}{${x.tex}}`);
    expect(highlightTex("a+b", x)).toBe("a+b");
  });

  it("全容：式の見出し、部品と確かさの印。証明の無い部品を選ぶと、下の行は「Lean の手は無い」", () => {
    const k = f.factors.findIndex((y) => y.id === "w.mean");
    const out = text(lensLines(ctx, [], [k], state, 120, 60, false));
    expect(out).toContain(f.title);
    expect(out).toContain(" Lean で証明 ");
    expect(out).toContain(" 数値で確認 ");
    expect(out).toContain(" 定義 ");
    expect(out).toContain("E[S] = nΣ");
    expect(out).toMatch(/この部品は「数値で確認」。Lean の手は無い/);
  });

  it("Lean で証明した部品を開くと、主張と手の一行ずつが並ぶ。証明の無い部品を開くと、⚠ で断る", () => {
    const e = f.factors.findIndex((y) => y.id === "w.exp");
    const open = text(lensLines(ctx, [{ focus: { kind: "factor", id: "w.exp" }, from: e }], [e], state, 140, 200, false));
    expect(open).toContain("LEAN で証明した主張");
    expect(open).toContain("rw [Matrix.mul_sum, Matrix.trace_sum]");
    expect(open).toContain("✓ ゴールなし");
    const d = f.factors.findIndex((y) => y.id === "w.det");
    const det = text(lensLines(ctx, [{ focus: { kind: "factor", id: "w.det" }, from: d }], [d], state, 140, 200, false));
    expect(det).toContain("⚠ この部品は Lean で証明していません（数値で確認）");
  });
});

describe("式の lens：道筋（式変形を一行ずつ）", () => {
  const all = lessons();
  const d = all.find((l) => l.content.id === "deriv-square")!;
  const ctx = { lessons: all, lesson: d, infos: {} };
  const f = d.content.formulas![0]!;
  const state = { ...initialState(all.indexOf(d)), stepIndex: 0, showTexSource: true };

  it("定理以外の 8 本は式のページで、検査を通る", () => {
    for (const id of ["deriv-square", "deriv-linear", "linear-map", "fisher-lda", "metropolis-hastings", "speed-zones", "quad-min", "product-max"]) {
      const l = all.find((x) => x.content.id === id)!;
      expect(l.content.formulas?.length, id).toBe(1);
      expect(validateLesson(l.content, l.proof), id).toEqual([]);
      // 教材のどの宣言も、式のページに入っている
      expect(new Set(l.content.parts.map((p) => p.decl)), id).toEqual(new Set(l.content.formulas![0]!.decls));
    }
  });

  it("行間：式の下に「なぜこの式か」、部品と道筋の行の下に一行の「なぜ」。欠けていれば読み込みで止まる", () => {
    const out = text(lensLines(ctx, [], [0], state, 140, 400, false));
    expect(out).toContain("なぜこの式か");
    expect(out).toMatch(/なぜ .+/);
    const c = JSON.parse(JSON.stringify(d.content)) as LessonContent;
    delete c.formulas![0]!.why;
    delete c.formulas![0]!.route![0]!.explain;
    const errs = validateLesson(c, d.proof).join("\n");
    expect(errs).toMatch(/なぜこの式か（why）が無い/);
    expect(errs).toMatch(/道筋 .+ の行間（why と explain）が無い/);
  });

  it("Lean で証明した道筋の行を開くと、途中の式変形となぜが、Lean の手より先に出る", () => {
    const k = f.factors.length + 2;
    const open = text(lensLines(ctx, [{ focus: { kind: "factor", id: f.route![2]!.id }, from: k }], [k], state, 140, 400, false));
    expect(open.indexOf("式の変形")).toBeGreaterThan(-1);
    expect(open.indexOf("式の変形")).toBeLessThan(open.indexOf("LEAN で証明した主張"));
  });

  it("部品の表の下に道筋が出る。行は a, b, c … で、確かさの印が付く", () => {
    const out = text(lensLines(ctx, [], [0], state, 140, 80, false));
    expect(out).toContain("道筋");
    expect(out).toMatch(/ c {2}= 2x \+ h +Lean で証明/);
    expect(out).toMatch(/ e {2}x = 1: .+数値で確認/);
  });

  it("Lean で証明した道筋の行を開くと、その行の補題の手が並ぶ", () => {
    const k = f.factors.length + 2; // 道筋の c
    const open = text(lensLines(ctx, [{ focus: { kind: "factor", id: f.route![2]!.id }, from: k }], [k], state, 140, 200, false));
    expect(open).toContain("rw [div_eq_iff hh]");
    expect(open).toContain("✓ ゴールなし");
  });
});

describe("式の lens：文字で出すときの TeX", async () => {
  const { texToUnicode } = await import("../src/core/tex.ts");
  it("色の指定は捨てて中身だけ。\\tfrac は分数、^{\\top} は ᵀ", () => {
    expect(texToUnicode("a + \\textcolor{#f5c451}{\\exp(x)}")).toBe("a + exp(x)");
    expect(texToUnicode("\\tfrac{1}{2} x_i^{\\top} A x_i")).toBe("1/2 xᵢᵀ A xᵢ");
    expect(texToUnicode("S_W = \\begin{pmatrix}5 & 4\\\\ 4 & 5\\end{pmatrix}")).toBe("S_W = (5 4; 4 5)");
    expect(texToUnicode("\\|w\\| = 1")).toBe("‖w‖ = 1");
  });
});

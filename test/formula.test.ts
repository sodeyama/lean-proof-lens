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

describe("式の lens：文字で出すときの TeX", async () => {
  const { texToUnicode } = await import("../src/core/tex.ts");
  it("色の指定は捨てて中身だけ。\\tfrac は分数、^{\\top} は ᵀ", () => {
    expect(texToUnicode("a + \\textcolor{#f5c451}{\\exp(x)}")).toBe("a + exp(x)");
    expect(texToUnicode("\\tfrac{1}{2} x_i^{\\top} A x_i")).toBe("1/2 xᵢᵀ A xᵢ");
  });
});

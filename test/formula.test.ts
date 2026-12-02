/**
 * 式の lens：教材の検査（部品の TeX が式の中にあること、確かさの印に見合う中身があること）と、画面（部品に色が付くこと、印）
 */
import { describe, expect, it } from "vitest";
import { formulaRows, validateLesson } from "../src/core/lesson.ts";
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
  const rowOf = (id: string) => formulaRows(f).findIndex((x) => x.id === id);
  const state = { ...initialState(all.indexOf(w)), stepIndex: 0, showTexSource: true };

  it("選んだ部品の TeX に色を付ける（式に無ければそのまま）", () => {
    const x = f.factors.find((y) => y.id === "w.det")!;
    expect(highlightTex(f.statement.tex, x)).toContain(`\\textcolor{#f5c451}{${x.tex}}`);
    expect(highlightTex("a+b", x)).toBe("a+b");
  });

  it("全容：式の見出し、部品と確かさの印。証明の無い部品を選ぶと、下の行は「Lean の手は無い」", () => {
    const k = rowOf("w.mean");
    const out = text(lensLines(ctx, [], [k], state, 120, 400, false));
    expect(out).toContain(f.title);
    expect(out).toContain(" Lean で証明 ");
    expect(out).toContain(" 数値で確認 ");
    expect(out).toContain(" 定義 ");
    expect(out).toContain("E[S] = nΣ");
    expect(out).toMatch(/この部品は「数値で確認」。Lean の手は無い/);
  });

  it("Lean で証明した部品を開くと、主張と手の一行ずつが並ぶ。証明の無い部品を開くと、⚠ で断る", () => {
    const e = rowOf("w.exp");
    const open = text(lensLines(ctx, [{ focus: { kind: "factor", id: "w.exp" }, from: e }], [e], state, 140, 200, false));
    expect(open).toContain("LEAN で証明した主張");
    expect(open).toContain("rw [Matrix.mul_sum, Matrix.trace_sum]");
    expect(open).toContain("✓ ゴールなし");
    const d = rowOf("w.det");
    const det = text(lensLines(ctx, [{ focus: { kind: "factor", id: "w.det" }, from: d }], [d], state, 140, 200, false));
    expect(det).toContain("⚠ この部品は Lean で証明していません（数値で確認）");
  });
});

describe("式の lens：導出が主軸（段・問い・部品）", () => {
  const all = lessons();
  const d = all.find((l) => l.content.id === "deriv-square")!;
  const ctx = { lessons: all, lesson: d, infos: {} };
  const f = d.content.formulas![0]!;
  const state = { ...initialState(all.indexOf(d)), stepIndex: 0, showTexSource: true };

  it("定理以外の 9 本は式のページで、検査を通る", () => {
    for (const id of ["deriv-square", "deriv-linear", "linear-map", "fisher-lda", "metropolis-hastings", "speed-zones", "quad-min", "product-max", "wishart"]) {
      const l = all.find((x) => x.content.id === id)!;
      expect(l.content.formulas?.length, id).toBe(1);
      expect(validateLesson(l.content, l.proof), id).toEqual([]);
      // 教材のどの宣言も、式のページに入っている
      expect(new Set(l.content.parts.map((p) => p.decl)), id).toEqual(new Set(l.content.formulas![0]!.decls));
    }
  });

  it("全容は 導出の段 → なぜこの式か（問い）→ 部品の表 の順。段の行には段の名前と確かさ", () => {
    const out = text(lensLines(ctx, [], [0], state, 140, 400, false));
    const a = out.indexOf("導出"), b = out.indexOf("なぜこの式か"), c = out.indexOf("式の部品");
    expect(a).toBeGreaterThan(-1);
    expect(a).toBeLessThan(b);
    expect(b).toBeLessThan(c);
    const k = f.route!.findIndex((x) => x.evidence === "proved");
    expect(out).toContain(f.route![k]!.title!);
    expect(out).toMatch(/Q1/);
  });

  it("導出の段を開くと、なぜこの段が要るか・式の変形・ひとことで・確かさのカード。Lean の手は下で開ける", () => {
    const k = f.route!.findIndex((x) => x.decls?.includes("LeanProofLens.DerivSquare.diffQuot_sq"));
    const open = text(lensLines(ctx, [{ focus: { kind: "factor", id: f.route![k]!.id }, from: k }], [k], state, 140, 400, false));
    for (const t of ["なぜこの段が要るか", "式の変形", "ひとことで", "確かさ"]) expect(open).toContain(t);
    expect(open.indexOf("なぜこの段が要るか")).toBeLessThan(open.indexOf("ひとことで"));
    expect(open).toContain("h を掛けた形にする"); // 補題の手（さらに開く）
  });

  it("問いを開くと、一言の答え・要点・答えにつながる段", () => {
    const k = f.route!.length; // 最初の問い
    const q = f.why![0]!;
    const open = text(lensLines(ctx, [{ focus: { kind: "factor", id: q.id }, from: k }], [k], state, 140, 400, false));
    expect(open).toContain("答え");
    expect(open).toContain(q.points[0]!.slice(0, 8));
    if (q.refs?.length) expect(open).toContain("この問いの出どころ");
  });

  it("導出の段・問い・部品のなぜが欠けたり、refs の先が無かったりすると、読み込みで止まる", () => {
    const c = JSON.parse(JSON.stringify(d.content)) as LessonContent;
    const g = c.formulas![0]!;
    delete g.route![0]!.summary;
    g.why = g.why!.slice(0, 1);
    delete g.factors[0]!.why;
    g.factors[0]!.refs = ["nope"];
    const errs = validateLesson(c, d.proof).join("\n");
    expect(errs).toMatch(/導出の段 .+ に title・why・steps・summary のどれかが無い/);
    expect(errs).toMatch(/問い・一言の答え・要点のそろった問いを 2 つ以上/);
    expect(errs).toMatch(/部品 .+ の why（なぜこの形か）が無い/);
    expect(errs).toMatch(/refs nope が無い/);
  });
});

describe("式の lens：カードから深く開く（定理の手と同じ操作）", async () => {
  const { activate, lensItems } = await import("../src/core/lens.ts");
  const all = lessons();
  const l = all.find((x) => x.content.id === "metropolis-hastings")!;
  const ctx = { lessons: all, lesson: l, infos: {} };
  const f = l.content.formulas![0]!;
  const state = { ...initialState(all.indexOf(l)), stepIndex: 0, showTexSource: true };

  it("段のカードの下に「この段が使うもの」：関係する段、文中の用語（定義を開く）。用語を開くと定義のカード", () => {
    const k = 0; // 最初の段
    const x = f.route![0]!;
    const items = lensItems({ kind: "factor", id: x.id }, ctx, 0);
    const tags = items.map((i) => (i.kind === "focus" ? `${i.tag}:${i.label}` : ""));
    expect(tags.some((t) => t.startsWith("用語:") && t.includes("定常分布"))).toBe(true);
    expect(tags.some((t) => t.startsWith("段:"))).toBe(true);
    const out = text(lensLines(ctx, [{ focus: { kind: "factor", id: x.id }, from: k }], [k], state, 140, 600, false));
    expect(out).toContain("この段が使うもの");
    // 用語を選んで開くと、入れ子で定義のカードが出る
    const j = items.findIndex((i) => i.kind === "focus" && i.focus.kind === "def");
    const m = activate(ctx, [{ focus: { kind: "factor", id: x.id }, from: k }], [k, j], 0);
    expect(m.chain).toHaveLength(2);
    expect(m.chain[1]!.focus.kind).toBe("def");
    const deep = text(lensLines(ctx, m.chain, m.cursor, state, 140, 900, false));
    expect(deep).toMatch(/定常分布/);
  });

  it("関係する段は、その場で入れ子に開く", () => {
    const x = f.route![0]!;
    const items = lensItems({ kind: "factor", id: x.id }, ctx, 0);
    const j = items.findIndex((i) => i.kind === "focus" && i.tag === "段");
    const m = activate(ctx, [{ focus: { kind: "factor", id: x.id }, from: 0 }], [0, j], 0);
    expect(m.chain[1]!.focus.kind).toBe("factor");
    const deep = text(lensLines(ctx, m.chain, m.cursor, state, 140, 900, false));
    expect(deep).toContain("なぜこの段が要るか");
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

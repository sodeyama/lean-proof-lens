import { describe, expect, it } from "vitest";
import { focusLabel, lensItems, namesIn, parsePrint, type LensContext, type LensItem } from "../src/core/lens.ts";
import { lessons } from "./helpers.ts";

// Lean 4.30.0 + Mathlib の実際の出力（#check @名前 と #print 名前）
const IS_GREATEST = parsePrint(
  "IsGreatest",
  "@IsGreatest : {α : Type u_1} → [LE α] → Set α → α → Prop",
  "def IsGreatest.{u_1} : {α : Type u_1} → [LE α] → Set α → α → Prop :=\nfun {α} [LE α] s a => a ∈ s ∧ a ∈ upperBounds s",
);
const LE_ANTISYMM = parsePrint(
  "le_antisymm",
  "@le_antisymm : ∀ {α : Type u_1} [inst : PartialOrder α] {a b : α}, a ≤ b → b ≤ a → a = b",
  "theorem le_antisymm.{u_1} : ∀ {α : Type u_1} [inst : PartialOrder α] {a b : α}, a ≤ b → b ≤ a → a = b :=\nfun {α} [PartialOrder α] {a b} => PartialOrder.le_antisymm a b",
);
const PARTIAL_ORDER = parsePrint(
  "PartialOrder",
  "PartialOrder : Type u_1 → Type u_1",
  [
    "class PartialOrder.{u_2} (α : Type u_2) : Type u_2",
    "number of parameters: 1",
    "parents:",
    "  PartialOrder.toPreorder : Preorder α",
    "fields:",
    "  PartialOrder.le_antisymm : ∀ (a b : α), a ≤ b → b ≤ a → a = b",
    "constructor:",
    "  PartialOrder.mk.{u_2} {α : Type u_2} [toPreorder : Preorder α] : PartialOrder α",
    "field notation resolution order:",
    "  PartialOrder, Preorder, LE, LT",
  ].join("\n"),
);
const SET_INTER = parsePrint("Set.inter", "@Set.inter : {α : Type u} → Set α → Set α → Set α", "protected def Set.inter.{u} : {α : Type u} → Set α → Set α → Set α :=\nfun {α} s₁ s₂ => {a | a ∈ s₁ ∧ a ∈ s₂}");

const labels = (xs: LensItem[]) => xs.map((x) => (x.kind === "focus" ? `${x.tag}:${x.label}` : `教材:${x.label}`));

describe("レンズ：Lean の #check・#print を読む", () => {
  it("種類を読み、定理の証明の項とクラスの構成子は捨てる", () => {
    expect(IS_GREATEST.kind).toBe("def");
    expect(LE_ANTISYMM.kind).toBe("theorem");
    expect(LE_ANTISYMM.print).toBeNull();
    expect(PARTIAL_ORDER.kind).toBe("class");
    expect(PARTIAL_ORDER.print).toContain("PartialOrder.le_antisymm");
    expect(PARTIAL_ORDER.print).not.toContain("constructor");
    expect(PARTIAL_ORDER.print).not.toContain("number of parameters");
    expect(SET_INTER.kind).toBe("def"); // protected def
  });

  it("式から寄る価値のある名前を拾う（束縛変数・型・自分自身は拾わない）", () => {
    expect(namesIn(`${IS_GREATEST.check}\n${IS_GREATEST.print}`, "IsGreatest")).toEqual(["LE", "Set", "upperBounds"]);
    expect(namesIn("exact le_antisymm hab hba")).toEqual(["le_antisymm"]);
    expect(namesIn(PARTIAL_ORDER.print!, "PartialOrder")).toEqual(["Preorder"]);
    expect(namesIn("rw [Set.mem_inter_iff] at h; exact h.1")).toEqual(["Set.mem_inter_iff"]);
    // 型の変数（{X : Type u}・fun {X} => の X）は名前ではない
    expect(namesIn("def IsOpen.{u} : {X : Type u} → [TopologicalSpace X] → Set X → Prop :=\nfun {X} [TopologicalSpace X] => TopologicalSpace.IsOpen", "IsOpen")).toEqual(["TopologicalSpace", "Set", "TopologicalSpace.IsOpen"]);
  });
});

describe("レンズ：寄れるもの", () => {
  const all = lessons();
  const li = all.findIndex((l) => l.content.id === "de-morgan");
  const lesson = all[li]!;
  const ctx = (infos = {}): LensContext => ({ lessons: all, lesson, infos });

  it("定理の段は、その定理の手（あらすじ）。別の定理の手は入らない", () => {
    const xs = lensItems({ kind: "theorem" }, ctx(), 0);
    expect(xs).toHaveLength(11);
    expect(xs.every((x) => x.kind === "focus" && x.focus.kind === "step" && x.focus.index <= 10)).toBe(true);
    expect(lensItems({ kind: "theorem" }, ctx(), 12)).toHaveLength(8);
  });

  it("一手の段は、使う補題・定義・仮定（作った手へ）・タクティクと、最後に Lean の状態", () => {
    for (let i = 0; i < lesson.steps.length; i++) {
      const xs = lensItems({ kind: "step", index: i }, ctx(), i);
      expect(xs.at(-1)).toMatchObject({ kind: "focus", focus: { kind: "goals", stepIndex: i } });
      // 仮定から寄る先の手は、その手より前で、同じ定理の中
      for (const x of xs) if (x.kind === "focus" && x.tag === "仮定" && x.focus.kind === "step") expect(x.focus.index).toBeLessThan(i);
    }
    const any = lesson.steps.flatMap((_, i) => labels(lensItems({ kind: "step", index: i }, ctx(), i)));
    expect(any.some((x) => x.startsWith("定義:補集合"))).toBe(true);
    expect(any.some((x) => x.startsWith("タクティク:"))).toBe(true);
    expect(any.some((x) => x.startsWith("仮定:"))).toBe(true);
  });

  it("名前の段は、Lean の #print に出てくる名前へさらに寄れる。辞書に定義があればそちらへ", () => {
    const xs = labels(lensItems({ kind: "name", name: "IsGreatest" }, ctx({ IsGreatest: IS_GREATEST }), 0));
    expect(xs).toContain("定義:LE");
    expect(xs).toContain("定義:upperBounds");
    const po = labels(lensItems({ kind: "def", key: "partial-order" }, ctx({ PartialOrder: PARTIAL_ORDER }), 0));
    expect(po).toContain("定義:Preorder");
    // まだ Lean に聞いていなければ、寄る先は出さない（問い合わせ中）
    expect(lensItems({ kind: "name", name: "IsGreatest" }, ctx(), 0)).toHaveLength(0);
  });

  it("パンくずの名前", () => {
    expect(focusLabel({ kind: "theorem" }, lesson, 0)).toBe("(A ∪ B)ᶜ = Aᶜ ∩ Bᶜ");
    expect(focusLabel({ kind: "step", index: 2 }, lesson, 2)).toBe(`3 ${lesson.steps[2]!.content.title}`);
    expect(focusLabel({ kind: "def", key: "open" }, lesson, 0)).toBe("開集合");
  });
});

describe("レンズ：その場で開く（開いている鎖は 1 本）", async () => {
  const { activate, closeInnermost, visibleRows } = await import("../src/core/lens.ts");
  const all = lessons();
  const lesson = all.find((l) => l.content.id === "de-morgan")!;
  const ctx: LensContext = { lessons: all, lesson, infos: {} };

  it("何も開いていなければ、見える行は定理の手だけ。開くと、その手の下に候補の行が挟まる", () => {
    expect(visibleRows(ctx, [], 0)).toHaveLength(11);
    const m = activate(ctx, [], [1], 0);
    expect(m.chain).toEqual([{ focus: { kind: "step", index: 1 }, from: 1 }]);
    expect(m.goStep).toBe(1);
    const rows = visibleRows(ctx, m.chain, 1);
    const n = lensItems({ kind: "step", index: 1 }, ctx, 1).length;
    expect(rows).toHaveLength(11 + n);
    expect(rows[2]).toEqual([1, 0]); // 手 2 のすぐ下に、その候補
    expect(rows[2 + n]).toEqual([2]); // その後に手 3 が続く
  });

  it("別の手を開くと前の手は閉じる。中の候補を開くと入れ子になり、Esc で内側から閉じて開いた行へ戻る", () => {
    let m = activate(ctx, [], [1], 0);
    m = activate(ctx, m.chain, [3], 1);
    expect(m.chain).toEqual([{ focus: { kind: "step", index: 3 }, from: 3 }]);
    m = activate(ctx, [], [1], 0);
    m = activate(ctx, m.chain, [1, 0], 1); // mem_compl_iff
    expect(m.chain).toHaveLength(2);
    expect(m.chain[1]).toMatchObject({ focus: { kind: "name", name: "mem_compl_iff" }, from: 0 });
    const c = closeInnermost(m.chain, [1, 0, 2]);
    expect(c).toEqual({ chain: [m.chain[0]], cursor: [1, 0] });
    expect(closeInnermost(c!.chain, c!.cursor)).toEqual({ chain: [], cursor: [1] });
    expect(closeInnermost([], [1])).toBeNull();
    // 開いている候補をもう一度 Enter すると閉じる
    expect(activate(ctx, m.chain, [1, 0], 1).chain).toHaveLength(1);
  });
});

describe("式の lens（証明が主役でない分野）：式を部品に分けて開く", async () => {
  const { activate, overviewRow, visibleRows } = await import("../src/core/lens.ts");
  const { formulaRows, pageDecls, pageFormula, pageLabel } = await import("../src/core/lesson.ts");
  const all = lessons();
  const lesson = all.find((l) => l.content.id === "wishart")!;
  const ctx: LensContext = { lessons: all, lesson, infos: {} };
  const f = lesson.content.formulas![0]!;
  /** 全容の行の番号（導出の段 → 問い → 部品の順） */
  const rowOf = (id: string) => formulaRows(f).findIndex((x) => x.id === id);
  const firstOf = (decl: string) => lesson.steps.find((s) => s.proof.decl === decl)!.index;

  it("式に入れた二つの定理は 1 ページにまとまり、見出しは「式」", () => {
    expect(pageDecls(lesson)).toEqual(["formula:wishart"]);
    expect(pageFormula(lesson, 0)?.id).toBe("wishart");
    expect(pageLabel(lesson, lesson.steps.length - 1)).toBe(`式：${f.title}`);
  });

  it("全容の行は部品。Lean で証明した部品を開くと、その定理の最初の手へ移る", () => {
    expect(visibleRows(ctx, [], 0)).toHaveLength(formulaRows(f).length);
    const k = rowOf("w.exp");
    const m = activate(ctx, [], [k], 0);
    expect(m.chain).toEqual([{ focus: { kind: "factor", id: "w.exp" }, from: k }]);
    expect(m.goStep).toBe(firstOf("LeanProofLens.Wishart.trace_scatter"));
    expect(overviewRow(lesson, m.goStep!)).toBe(rowOf("w.d2")); // 手から戻る先は、その定理を使う最初の行（主軸の導出の段）
    // 中身：その定理の手（4 つ）と、Mathlib の名前
    const items = lensItems({ kind: "factor", id: "w.exp" }, ctx, m.goStep!);
    expect(labels(items).filter((x) => x.startsWith("手:"))).toHaveLength(4);
    expect(labels(items)).toContain("補題:Matrix.trace_vecMulVec");
  });

  it("証明の無い部品は手を移さない。部品の中の部品・手は、その場で入れ子に開く", () => {
    const k = rowOf("w.mean");
    expect(activate(ctx, [], [k], 0).goStep).toBeUndefined();
    const s = rowOf("w.S");
    const m = activate(ctx, [], [s], 0);
    const items = lensItems(m.chain[0]!.focus, ctx, 0);
    expect(items[0]).toMatchObject({ kind: "focus", focus: { kind: "factor", id: "w.outer" }, evidence: "definition" });
    const e = rowOf("w.exp");
    const m2 = activate(ctx, [], [e], 0);
    const j = lensItems(m2.chain[0]!.focus, ctx, m2.goStep!).findIndex((x) => x.kind === "focus" && x.focus.kind === "step");
    const m3 = activate(ctx, m2.chain, [e, j], m2.goStep!);
    expect(m3.chain).toHaveLength(2);
    expect(m3.chain[1]!.focus.kind).toBe("step");
    expect(m3.cursor).toEqual([e, j]);
  });

  it("パンくずは部品の式", () => {
    expect(focusLabel({ kind: "factor", id: "w.det" }, lesson, 0)).toBe("|S|^((n−p−1)/2)");
  });
});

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

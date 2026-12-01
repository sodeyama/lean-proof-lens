import { describe, expect, it } from "vitest";
import { glossForCode, isMarkerOrCommentLine, tokenizeLean } from "../src/core/leanGloss.ts";

describe("Lean を読みやすくする", () => {
  it("行をキーワード・タクティク・補題・コメントに分ける", () => {
    const t = tokenizeLean("  simp only [mem_compl_iff, mem_union] -- 言い換え");
    expect(t.find((x) => x.text === "simp")?.kind).toBe("tactic");
    expect(t.find((x) => x.text === "only")?.kind).toBe("name");
    expect(t.find((x) => x.text === "mem_compl_iff")?.kind).toBe("lemma");
    expect(t.at(-1)).toEqual({ text: "-- 言い換え", kind: "comment" });
    expect(tokenizeLean("theorem t (A : Set α) : A ⊆ A := by").find((x) => x.text === "theorem")?.kind).toBe("keyword");
    expect(tokenizeLean("    · intro h").find((x) => x.text === "intro")?.kind).toBe("tactic");
  });

  it("一手のコードから、タクティクと補題の意味を出す", () => {
    const g = glossForCode("  simp only [mem_compl_iff, mem_union, mem_inter_iff]");
    expect(g.map((x) => x.term)).toEqual(["simp only", "mem_compl_iff", "mem_union", "mem_inter_iff"]);
    expect(g[1]!.meaning).toContain("x ∉ A");
    expect(glossForCode("    exact h (Or.inl hA)").map((x) => x.term)).toEqual(["exact", "Or.inl"]);
    expect(glossForCode("  rw [Set.compl_union]").map((x) => x.term)).toEqual(["rw", "Set.compl_union"]);
    expect(glossForCode("  have h : a ∈ f a ↔ a ∉ f a := Set.ext_iff.mp ha a").map((x) => x.term)).toEqual(["have", "Set.ext_iff"]);
    expect(glossForCode("  exact hf.isOpen_preimage (g ⁻¹' U) hV").map((x) => x.term)).toEqual(["exact", "isOpen_preimage"]);
  });

  it("印やコメントだけの行を見分ける", () => {
    expect(isMarkerOrCommentLine("  -- @step dm.ext")).toBe(true);
    expect(isMarkerOrCommentLine("  · -- @step dm.fwd")).toBe(true);
    expect(isMarkerOrCommentLine("  ext x")).toBe(false);
  });
});

import Mathlib.Data.Set.Basic

/-!
# ド・モルガンの法則：(A ∪ B)ᶜ = Aᶜ ∩ Bᶜ

集合の等号を示すため、任意の点 x を取り、所属の同値を両方向で示す。
既存のド・モルガンの定理（`Set.compl_union`）や `simp` で丸ごと閉じず、
所属を論理式へ言い換える一手（`simp only` に使う補題を名指し）だけを使う。

対の法則 (A ∩ B)ᶜ = Aᶜ ∪ Bᶜ は、片方向で排中律（`by_cases`）を使う。
-/

namespace LeanProofLens.DeMorgan

open Set

variable {α : Type*}

theorem compl_union_eq (A B : Set α) : (A ∪ B)ᶜ = Aᶜ ∩ Bᶜ := by
  -- @step dm.ext
  ext x
  -- @step dm.unfold
  simp only [mem_compl_iff, mem_union, mem_inter_iff]
  -- @step dm.split
  constructor
  · -- @step dm.fwd.intro
    intro h
    -- @step dm.fwd.and
    constructor
    · -- @step dm.fwd.notA
      intro hA
      exact h (Or.inl hA)
    · -- @step dm.fwd.notB
      intro hB
      exact h (Or.inr hB)
  · -- @step dm.bwd.intro
    intro h hAB
    -- @step dm.bwd.cases
    rcases hAB with hA | hB
    · -- @step dm.bwd.inl
      exact h.1 hA
    · -- @step dm.bwd.inr
      exact h.2 hB

theorem compl_inter_eq (A B : Set α) : (A ∩ B)ᶜ = Aᶜ ∪ Bᶜ := by
  -- @step dual.ext
  ext x
  -- @step dual.unfold
  simp only [mem_compl_iff, mem_union, mem_inter_iff]
  -- @step dual.split
  constructor
  · -- @step dual.fwd.intro
    intro h
    -- @step dual.fwd.em
    by_cases hA : x ∈ A
    · -- @step dual.fwd.inA
      right
      intro hB
      exact h ⟨hA, hB⟩
    · -- @step dual.fwd.notA
      left
      exact hA
  · -- @step dual.bwd
    rintro (hA | hB) ⟨hA', hB'⟩
    · exact hA hA'
    · exact hB hB'

end LeanProofLens.DeMorgan

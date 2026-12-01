import Mathlib

/-!
# 分配法則：A ∩ (B ∪ C) = (A ∩ B) ∪ (A ∩ C)

集合の等号は ext で「任意の x について、左に属する ↔ 右に属する」にする。
両方向とも、「または」は場合分け（rintro のパターン）、「かつ」は組 ⟨_, _⟩ で扱う。
-/

namespace LeanProofLens.Distrib

theorem inter_union_distrib' {α : Type*} (A B C : Set α) :
    A ∩ (B ∪ C) = (A ∩ B) ∪ (A ∩ C) := by
  -- @step dist.ext
  ext x
  -- @step dist.split
  constructor
  · -- @step dist.fwd.intro
    rintro ⟨hA, hB | hC⟩
    · -- @step dist.fwd.left
      exact Or.inl ⟨hA, hB⟩
    · -- @step dist.fwd.right
      exact Or.inr ⟨hA, hC⟩
  · -- @step dist.bwd.intro
    rintro (⟨hA, hB⟩ | ⟨hA, hC⟩)
    · -- @step dist.bwd.left
      exact ⟨hA, Or.inl hB⟩
    · -- @step dist.bwd.right
      exact ⟨hA, Or.inr hC⟩

end LeanProofLens.Distrib

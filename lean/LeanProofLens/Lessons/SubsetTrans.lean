import Mathlib

/-!
# 包含の推移律：A ⊆ B かつ B ⊆ C なら A ⊆ C

「⊆」は「A の元はどれも B の元」という ∀ と → の主張。
任意の元 x を取り、仮定を二回つないで C まで運ぶ。
-/

namespace LeanProofLens.SubsetTrans

theorem subset_trans' {α : Type*} {A B C : Set α} (hAB : A ⊆ B) (hBC : B ⊆ C) : A ⊆ C := by
  -- @step sub.intro
  intro x hx
  -- @step sub.ab
  have hxB : x ∈ B := hAB hx
  -- @step sub.bc
  exact hBC hxB

end LeanProofLens.SubsetTrans

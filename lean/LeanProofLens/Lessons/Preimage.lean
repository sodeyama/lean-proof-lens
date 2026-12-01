import Mathlib

/-!
# 逆像は共通部分と補集合を保つ

f⁻¹(U) = { x | f(x) ∈ U }。定義を開くと、両辺は「同じことを言っている」だけになる。
show で定義を開いた形を書き、Iff.rfl（同じ命題どうしの ↔）で閉じる。
-/

namespace LeanProofLens.Preimage

theorem preimage_inter' {α β : Type*} (f : α → β) (U V : Set β) :
    f ⁻¹' (U ∩ V) = f ⁻¹' U ∩ f ⁻¹' V := by
  -- @step pre.ext
  ext x
  -- @step pre.show
  show f x ∈ U ∩ V ↔ f x ∈ U ∧ f x ∈ V
  -- @step pre.rfl
  exact Iff.rfl

theorem preimage_compl' {α β : Type*} (f : α → β) (U : Set β) :
    f ⁻¹' Uᶜ = (f ⁻¹' U)ᶜ := by
  -- @step prc.ext
  ext x
  -- @step prc.show
  show ¬ f x ∈ U ↔ ¬ f x ∈ U
  -- @step prc.rfl
  exact Iff.rfl

end LeanProofLens.Preimage

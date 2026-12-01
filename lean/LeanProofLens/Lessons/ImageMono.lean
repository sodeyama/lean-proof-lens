import Mathlib

/-!
# 像は包含を保つ：A ⊆ B なら f(A) ⊆ f(B)

f(A) = { f(x) | x ∈ A }。y ∈ f(A) は「ある x ∈ A で f(x) = y」という ∃ の主張。
∃ を開いて x を取り出し、同じ x が B でも使えることを示す。
-/

namespace LeanProofLens.ImageMono

theorem image_mono' {α β : Type*} (f : α → β) {A B : Set α} (h : A ⊆ B) :
    f '' A ⊆ f '' B := by
  -- @step img.intro
  intro y hy
  -- @step img.obtain
  obtain ⟨x, hxA, rfl⟩ := hy
  -- @step img.refine
  refine ⟨x, ?_, rfl⟩
  -- @step img.exact
  exact h hxA

end LeanProofLens.ImageMono

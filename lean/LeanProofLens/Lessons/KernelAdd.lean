import Mathlib

/-!
# 線形写像の核は和で閉じる

f(x) = 0 かつ f(y) = 0 なら、f(x + y) = f(x) + f(y) = 0 + 0 = 0。
-/

namespace LeanProofLens.KernelAdd

variable {V W : Type*} [AddCommGroup V] [Module ℝ V] [AddCommGroup W] [Module ℝ W]

theorem ker_add (f : V →ₗ[ℝ] W) {x y : V} (hx : f x = 0) (hy : f y = 0) : f (x + y) = 0 := by
  -- @step ka.add
  rw [map_add]
  -- @step ka.hyp
  rw [hx, hy]
  -- @step ka.zero
  exact add_zero 0

end LeanProofLens.KernelAdd

import Mathlib

/-!
# 線形写像は 0 を 0 に送る

線形写像 f は f(c • v) = c • f(v) を満たす。0 = 0 • 0 と書けば、f(0) = 0 • f(0) = 0。
-/

namespace LeanProofLens.LinearZero

variable {V W : Type*} [AddCommGroup V] [Module ℝ V] [AddCommGroup W] [Module ℝ W]

theorem map_zero' (f : V →ₗ[ℝ] W) : f 0 = 0 := by
  -- @step lz.smul
  rw [← zero_smul ℝ (0 : V)]
  -- @step lz.map
  rw [f.map_smul]
  -- @step lz.zero
  exact zero_smul ℝ (f 0)

end LeanProofLens.LinearZero

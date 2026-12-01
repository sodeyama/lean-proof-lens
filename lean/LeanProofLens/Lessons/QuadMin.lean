import Mathlib

/-!
# x² − 2x の最小値は −1（x = 1 のとき）

平方完成：x² − 2x = (x − 1)² − 1。(x − 1)² ≥ 0 なので x² − 2x ≥ −1、等号は x = 1。
-/

namespace LeanProofLens.QuadMin

theorem quad_ge (x : ℝ) : -1 ≤ x ^ 2 - 2 * x := by
  -- @step qm.sq
  have h : 0 ≤ (x - 1) ^ 2 := sq_nonneg (x - 1)
  -- @step qm.expand
  have e : (x - 1) ^ 2 = x ^ 2 - 2 * x + 1 := by ring
  -- @step qm.close
  linarith

theorem quad_at_one : (1 : ℝ) ^ 2 - 2 * 1 = -1 := by
  -- @step qm.eval
  norm_num

end LeanProofLens.QuadMin

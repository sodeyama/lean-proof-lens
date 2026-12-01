import Mathlib

/-!
# 和が一定なら、積は等しいときに最大

ab ≤ ((a + b) / 2)²。差は (a − b)² / 4 ≥ 0 で、等号は a = b。
-/

namespace LeanProofLens.ProductMax

theorem mul_le_half_sq (a b : ℝ) : a * b ≤ ((a + b) / 2) ^ 2 := by
  -- @step pm.sq
  have h : 0 ≤ (a - b) ^ 2 := sq_nonneg (a - b)
  -- @step pm.expand
  have e : ((a + b) / 2) ^ 2 = a * b + (a - b) ^ 2 / 4 := by ring
  -- @step pm.div
  have q : 0 ≤ (a - b) ^ 2 / 4 := div_nonneg h (by norm_num)
  -- @step pm.close
  linarith

end LeanProofLens.ProductMax

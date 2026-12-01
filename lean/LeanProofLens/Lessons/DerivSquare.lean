import Mathlib

/-!
# x · x の導関数は 2x（積の微分から）

恒等関数 y ↦ y の微分係数は 1。積の微分 (uv)' = u'v + uv' で、(x · x)' = 1 · x + x · 1 = 2x。
-/

namespace LeanProofLens.DerivSquare

theorem deriv_mul_self (x : ℝ) : HasDerivAt (fun y => y * y) (2 * x) x := by
  -- @step ds.prod
  have hm := (hasDerivAt_id' x).mul (hasDerivAt_id' x)
  -- @step ds.rewrite
  rw [show (2 : ℝ) * x = 1 * x + x * 1 by ring]
  -- @step ds.exact
  exact hm

end LeanProofLens.DerivSquare

import Mathlib

/-!
# 微分の線形性：(3x² + x)' = 6x + 1

(x²)' = 2x を 3 倍し、x' = 1 を足す。微分は「定数倍」と「和」を保つ。
-/

namespace LeanProofLens.DerivLinear

theorem deriv_poly (x : ℝ) : HasDerivAt (fun y => 3 * y ^ 2 + y) (6 * x + 1) x := by
  -- @step dl.pow
  have h1 := (hasDerivAt_pow 2 x).const_mul 3
  -- @step dl.id
  have h2 := hasDerivAt_id' x
  -- @step dl.add
  have h := h1.add h2
  -- @step dl.convert
  convert h using 1
  -- @step dl.ring
  ring

end LeanProofLens.DerivLinear

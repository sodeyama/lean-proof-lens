import Mathlib

/-!
# 数学的帰納法：0 + 1 + … + n

2 · (0 + 1 + … + n) = n (n + 1) を n についての帰納法で示す。
n = 0 のときを確かめ、n = k で成り立てば n = k + 1 でも成り立つことを示す。
-/

namespace LeanProofLens.InductionSum

open Finset

theorem two_mul_sum_range (n : ℕ) : 2 * ∑ i ∈ range (n + 1), i = n * (n + 1) := by
  -- @step ind.induction
  induction' n with k ih
  · -- @step ind.zero
    simp
  · -- @step ind.succ.rw
    rw [sum_range_succ, mul_add, ih]
    -- @step ind.succ.ring
    ring

end LeanProofLens.InductionSum

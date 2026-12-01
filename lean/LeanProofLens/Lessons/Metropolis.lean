import Mathlib

/-!
# メトロポリス・ヘイスティングス法：受理確率と詳細釣り合い

目標の分布を π、提案分布を q（x から y を提案する確率を q(x→y)）とする。
メトロポリス・ヘイスティングス法では、x から y への提案を確率

  α(x, y) = min(1, π(y) q(y→x) / (π(x) q(x→y)))

で受理する。このとき x から y へ移る流れ π(x) q(x→y) α(x, y) と、逆向きの流れが等しい（詳細釣り合い条件）。
詳細釣り合いが成り立てば π は定常分布になる（ここでは Lean で示さず、紙で説明する）。

a = π(x) q(x→y)、b = π(y) q(y→x) と書くと、示すことは a · min(1, b/a) = b · min(1, a/b)。
どちらも min(a, b) に等しい。
-/

namespace LeanProofLens.Metropolis

/-- 補題：a > 0 なら a · min(1, b/a) = min(a, b)（流れは、二つの重みの小さいほう） -/
theorem mul_min_one_div (a b : ℝ) (ha : 0 < a) : a * min 1 (b / a) = min a b := by
  -- @step mh.distrib
  rw [mul_min_of_nonneg _ _ ha.le]
  -- @step mh.cancel
  rw [mul_one, mul_div_cancel₀ b ha.ne']

/-- 詳細釣り合い：π(x) q(x→y) α(x, y) = π(y) q(y→x) α(y, x) -/
theorem detailed_balance (pix piy qxy qyx : ℝ) (h₁ : 0 < pix * qxy) (h₂ : 0 < piy * qyx) :
    pix * qxy * min 1 (piy * qyx / (pix * qxy)) = piy * qyx * min 1 (pix * qxy / (piy * qyx)) := by
  -- @step mh.left
  rw [mul_min_one_div _ _ h₁]
  -- @step mh.right
  rw [mul_min_one_div _ _ h₂]
  -- @step mh.comm
  exact min_comm _ _

/-- 受理確率は 0 より大きく 1 以下（確率として意味がある） -/
theorem accept_prob_mem (a b : ℝ) (ha : 0 < a) (hb : 0 < b) : 0 < min 1 (b / a) ∧ min 1 (b / a) ≤ 1 := by
  -- @step mh.split
  constructor
  · -- @step mh.pos
    exact lt_min one_pos (div_pos hb ha)
  · -- @step mh.le
    exact min_le_left _ _

end LeanProofLens.Metropolis

import Mathlib

/-!
# 微分の定義で x² の導関数を読む

x から x + h までの平均の傾き（差分商）((x + h)² − x²) / h を取り、h を 0 に近づける。
差分商は 2x + h に等しいので、行き先は 2x。

* `diffQuot_sq`：h ≠ 0 なら ((x + h)² − x²) / h = 2x + h（展開して h で割る）
* `deriv_sq`：(x²)' = 2x。微分係数の定義（差分商の極限）どおりに示す
* `deriv_mul_self`：別の道。積の微分 (uv)' = u'v + uv' からも 2x が出る
-/

namespace LeanProofLens.DerivSquare

open Filter Topology

/-- 差分商は 2x + h（h ≠ 0） -/
theorem diffQuot_sq (x h : ℝ) (hh : h ≠ 0) : ((x + h) ^ 2 - x ^ 2) / h = 2 * x + h := by
  -- @step dq.mul
  rw [div_eq_iff hh]
  -- @step dq.ring
  ring

/-- (x²)' = 2x：差分商 ((x + h)² − x²) / h の h → 0 での行き先 -/
theorem deriv_sq (x : ℝ) : HasDerivAt (fun y => y ^ 2) (2 * x) x := by
  -- @step dsq.def
  rw [hasDerivAt_iff_tendsto_slope_zero]
  -- @step dsq.lim
  have hlim : Tendsto (fun h : ℝ => 2 * x + h) (𝓝[≠] 0) (𝓝 (2 * x)) := by
    have h0 : Tendsto (fun h : ℝ => 2 * x + h) (𝓝 0) (𝓝 (2 * x + 0)) :=
      tendsto_const_nhds.add tendsto_id
    rw [add_zero] at h0
    exact h0.mono_left nhdsWithin_le_nhds
  -- @step dsq.congr
  refine hlim.congr' ?_
  -- @step dsq.near
  filter_upwards [self_mem_nhdsWithin] with h hh
  -- @step dsq.quot
  rw [smul_eq_mul, inv_mul_eq_div, diffQuot_sq x h hh]

/-- 別の道：積の微分で (x · x)' = 1 · x + x · 1 = 2x -/
theorem deriv_mul_self (x : ℝ) : HasDerivAt (fun y => y * y) (2 * x) x := by
  -- @step ds.prod
  have hm := (hasDerivAt_id' x).mul (hasDerivAt_id' x)
  -- @step ds.rewrite
  rw [show (2 : ℝ) * x = 1 * x + x * 1 by ring]
  -- @step ds.exact
  exact hm

end LeanProofLens.DerivSquare

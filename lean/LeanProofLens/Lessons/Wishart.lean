import Mathlib

/-!
# ウィシャート分布の式を読む：Lean で確かめる二つの部品

x₁, …, xₙ が独立に N_p(0, Σ) に従うとき、S = Σᵢ xᵢxᵢᵀ はウィシャート分布 W_p(Σ, n) に従い、n ≥ p なら密度は

  f(S) = |S|^((n−p−1)/2) · exp(−½ tr(Σ⁻¹S)) / (2^(np/2) · |Σ|^(n/2) · Γ_p(n/2))

Mathlib にはウィシャート分布そのものは無い。ここでは式の部品のうち二つを Lean で確かめる。

* `trace_scatter`：tr(A S) = Σᵢ xᵢᵀ A xᵢ。A = Σ⁻¹ とすると、exp の中身は正規分布の密度の exp の中身を n 個足したもの
* `wishartOne_eq_gamma`：p = 1 のとき、密度は形 n/2・率 1/(2σ²) のガンマ分布（σ²χ²ₙ）の密度に一致する
-/

namespace LeanProofLens.Wishart

open Matrix

/-- tr(A · Σᵢ xᵢxᵢᵀ) = Σᵢ xᵢᵀ A xᵢ -/
theorem trace_scatter {n p : ℕ} (A : Matrix (Fin p) (Fin p) ℝ) (x : Fin n → Fin p → ℝ) :
    (A * ∑ i, vecMulVec (x i) (x i)).trace = ∑ i, x i ⬝ᵥ (A *ᵥ x i) := by
  -- @step wt.sum
  rw [Matrix.mul_sum, Matrix.trace_sum]
  -- @step wt.each
  refine Finset.sum_congr rfl fun i _ => ?_
  -- @step wt.outer
  rw [Matrix.mul_vecMulVec, Matrix.trace_vecMulVec]
  -- @step wt.comm
  exact dotProduct_comm _ _

/-- p = 1 のウィシャート分布の密度（S = s、Σ = v）。一般の式に p = 1 を入れ、Γ₁ = Γ としたもの -/
noncomputable def wishartOne (n v s : ℝ) : ℝ :=
  s ^ ((n - 1 - 1) / 2) * Real.exp (-(1 / 2) * (v⁻¹ * s)) / (2 ^ (n * 1 / 2) * v ^ (n / 2) * Real.Gamma (n / 2))

theorem wishartOne_eq_gamma (n v s : ℝ) (hv : 0 < v) (hs : 0 ≤ s) :
    wishartOne n v s = ProbabilityTheory.gammaPDFReal (n / 2) (1 / (2 * v)) s := by
  -- @step w1.unfold
  rw [wishartOne, ProbabilityTheory.gammaPDFReal, if_pos hs]
  -- @step w1.rate
  have hr : (1 / (2 * v)) ^ (n / 2) = 1 / (2 ^ (n / 2) * v ^ (n / 2)) := by
    rw [one_div, Real.inv_rpow (by positivity), Real.mul_rpow (by norm_num) hv.le, one_div]
  -- @step w1.pow
  have he : (n - 1 - 1) / 2 = n / 2 - 1 := by ring
  -- @step w1.arg
  have ha : -(1 / 2) * (v⁻¹ * s) = -(1 / (2 * v) * s) := by field_simp
  -- @step w1.close
  rw [hr, he, ha, mul_one]
  ring

end LeanProofLens.Wishart

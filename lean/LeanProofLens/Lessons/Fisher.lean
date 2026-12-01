import Mathlib

/-!
# フィッシャーの判別分析：判別基準の最大値と、最大にする向き

二つのクラスの平均を μ₀, μ₁、クラス内の散らばり行列を S_W（正定値）とする。
射影の向き w に対するフィッシャーの判別基準は J(w) = (wᵀ(μ₁ − μ₀))² / (wᵀ S_W w)。

内積を ⟨u, v⟩ = uᵀ S_W v と取り直し、d = S_W⁻¹(μ₁ − μ₀) と置くと、
wᵀ(μ₁ − μ₀) = ⟨w, d⟩、wᵀ S_W w = ⟨w, w⟩ なので J(w) = ⟨w, d⟩² / ⟨w, w⟩。
したがって、一般の実内積空間で次の二つを示せばよい。

* `fisherJ_le`：J(w) ≤ ⟨d, d⟩（コーシー＝シュワルツの不等式）
* `fisherJ_self`：w = d で J(d) = ⟨d, d⟩（上界に届く。最適な向きは S_W⁻¹(μ₁ − μ₀)）
-/

namespace LeanProofLens.Fisher

variable {E : Type*} [NormedAddCommGroup E] [InnerProductSpace ℝ E]

/-- フィッシャーの判別基準（S_W の内積で書いたもの）：J(w) = ⟨w, d⟩² / ⟨w, w⟩ -/
noncomputable def fisherJ (d w : E) : ℝ := inner ℝ w d ^ 2 / inner ℝ w w

theorem fisherJ_le (d w : E) (hw : w ≠ 0) : fisherJ d w ≤ inner ℝ d d := by
  -- @step fd.unfold
  unfold fisherJ
  -- @step fd.pos
  have hpos : 0 < inner ℝ w w := real_inner_self_pos.mpr hw
  -- @step fd.clear
  rw [div_le_iff₀ hpos]
  -- @step fd.cs
  have cs : inner ℝ w d * inner ℝ w d ≤ inner ℝ w w * inner ℝ d d := real_inner_mul_inner_self_le w d
  -- @step fd.close
  calc inner ℝ w d ^ 2 = inner ℝ w d * inner ℝ w d := sq _
    _ ≤ inner ℝ w w * inner ℝ d d := cs
    _ = inner ℝ d d * inner ℝ w w := mul_comm _ _

theorem fisherJ_self (d : E) (hd : d ≠ 0) : fisherJ d d = inner ℝ d d := by
  -- @step fe.unfold
  unfold fisherJ
  -- @step fe.ne
  have hne : inner ℝ d d ≠ 0 := (real_inner_self_pos.mpr hd).ne'
  -- @step fe.cancel
  rw [sq, mul_div_assoc, div_self hne, mul_one]

end LeanProofLens.Fisher

import Mathlib

/-!
# 線形写像の式 f(a u + b v) = a f(u) + b f(v) を読む

線形写像は「伸ばして足してから写す」と「写してから伸ばして足す」が同じ写像。
Mathlib の LinearMap はこれを f(x + y) = f(x) + f(y)（map_add）と f(c • v) = c • f(v)（map_smul）で持つ。
この式から出る二つのことを Lean で確かめる。

* `map_zero'`：a = 0 と置いた場合。f(0) = 0（原点は動かない）
* `ker_add`：f(x) = 0、f(y) = 0 なら f(x + y) = 0（0 に潰れる向きは、足しても外に出ない）
-/

namespace LeanProofLens.Linear

variable {V W : Type*} [AddCommGroup V] [Module ℝ V] [AddCommGroup W] [Module ℝ W]

theorem map_zero' (f : V →ₗ[ℝ] W) : f 0 = 0 := by
  -- @step lz.smul
  rw [← zero_smul ℝ (0 : V)]
  -- @step lz.map
  rw [f.map_smul]
  -- @step lz.zero
  exact zero_smul ℝ (f 0)

theorem ker_add (f : V →ₗ[ℝ] W) {x y : V} (hx : f x = 0) (hy : f y = 0) : f (x + y) = 0 := by
  -- @step ka.add
  rw [map_add]
  -- @step ka.hyp
  rw [hx, hy]
  -- @step ka.zero
  exact add_zero 0

end LeanProofLens.Linear

import Mathlib

/-!
# 等式の書き換え：rw・calc・ring

等式 a = b を持っていれば、a を b に書き換えてよい（rw）。等式をつなげて示す（calc）。
文字式の展開は ring が一手で確かめる。
-/

namespace LeanProofLens.Rewrite

theorem add_one_of_eq (a b : ℝ) (h : a = b) : a + 1 = b + 1 := by
  -- @step rw.rw
  rw [h]

theorem eq_trans' (a b c : ℝ) (h1 : a = b) (h2 : b = c) : a = c := by
  -- @step rw.calc
  calc a = b := h1
    _ = c := h2

theorem sq_add (a b : ℝ) : (a + b) ^ 2 = a ^ 2 + 2 * a * b + b ^ 2 := by
  -- @step rw.ring
  ring

end LeanProofLens.Rewrite

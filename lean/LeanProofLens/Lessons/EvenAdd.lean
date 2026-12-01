import Mathlib

/-!
# 偶数＋偶数は偶数

Even m は「m = k + k となる k がある」。仮定の ∃ から証拠を取り出し（obtain）、
結論の ∃ には証拠を出し（use）、残った等式を書き換えと計算で示す。
-/

namespace LeanProofLens.EvenAdd

theorem even_add_even (m n : ℕ) (hm : Even m) (hn : Even n) : Even (m + n) := by
  -- @step ev.obtain.m
  obtain ⟨k, hk⟩ := hm
  -- @step ev.obtain.n
  obtain ⟨l, hl⟩ := hn
  -- @step ev.use
  use k + l
  -- @step ev.rw
  rw [hk, hl]
  -- @step ev.ring
  ring

end LeanProofLens.EvenAdd

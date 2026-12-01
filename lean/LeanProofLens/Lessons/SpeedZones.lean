import Mathlib.Data.Real.Basic
import Mathlib.Order.Interval.Set.Basic

/-!
# 走行速度のゾーン（半開区間）

速度を [a, b), [b, c) … の半開区間に分ける。境界値 b は上のゾーンにだけ入る。
度数・割合の集計そのものは TypeScript 側の人工データで、ここでは形式検証していない。
-/

namespace LeanProofLens.SpeedZones

theorem boundary_not_in_lower (a b : ℝ) : b ∉ Set.Ico a b := by
  -- @step sz.lower.unfold
  rw [Set.mem_Ico]
  -- @step sz.lower.intro
  intro h
  -- @step sz.lower.contra
  exact lt_irrefl b h.2

theorem boundary_in_upper (b c : ℝ) (hbc : b < c) : b ∈ Set.Ico b c := by
  -- @step sz.upper.unfold
  rw [Set.mem_Ico]
  -- @step sz.upper.split
  constructor
  · -- @step sz.upper.le
    exact le_refl b
  · -- @step sz.upper.lt
    exact hbc

theorem zones_disjoint (a b c : ℝ) : Disjoint (Set.Ico a b) (Set.Ico b c) := by
  -- @step sz.disj.left
  rw [Set.disjoint_left]
  -- @step sz.disj.intro
  intro x hx1 hx2
  -- @step sz.disj.contra
  exact absurd hx2.1 (not_le.mpr hx1.2)

end LeanProofLens.SpeedZones

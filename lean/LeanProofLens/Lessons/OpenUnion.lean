import Mathlib

/-!
# 開集合の和は開集合

位相の公理「開集合をいくつ（無限個でも）集めても、その和集合は開」（isOpen_sUnion）から、
二つの和 U ∪ V が開であることを示す。U ∪ V を「集まり {U, V} の和集合」と見直すのが要点。
-/

namespace LeanProofLens.OpenUnion

theorem open_union_from_axiom {X : Type*} [TopologicalSpace X] {U V : Set X}
    (hU : IsOpen U) (hV : IsOpen V) : IsOpen (U ∪ V) := by
  -- @step ou.pair
  rw [← Set.sUnion_pair U V]
  -- @step ou.axiom
  apply isOpen_sUnion
  -- @step ou.each
  intro W hW
  -- @step ou.cases
  rcases hW with rfl | rfl
  · -- @step ou.left
    exact hU
  · -- @step ou.right
    exact hV

theorem open_iUnion' {X ι : Type*} [TopologicalSpace X] {U : ι → Set X}
    (h : ∀ i, IsOpen (U i)) : IsOpen (⋃ i, U i) := by
  -- @step oi.lib
  exact isOpen_iUnion h

end LeanProofLens.OpenUnion

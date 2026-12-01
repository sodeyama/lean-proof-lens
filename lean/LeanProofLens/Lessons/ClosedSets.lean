import Mathlib

/-!
# 閉集合：補集合が開集合である集合

閉集合の定義は「補集合が開」。Lean では isOpen_compl_iff : IsOpen sᶜ ↔ IsClosed s で行き来する。
開集合の補集合は閉、閉集合二つの共通部分は閉（ド・モルガンで開集合の和に直す）を示す。
-/

namespace LeanProofLens.ClosedSets

theorem closed_compl_of_open {X : Type*} [TopologicalSpace X] {U : Set X}
    (hU : IsOpen U) : IsClosed Uᶜ := by
  -- @step cl.def
  rw [← isOpen_compl_iff]
  -- @step cl.cc
  rw [compl_compl]
  -- @step cl.exact
  exact hU

theorem closed_inter' {X : Type*} [TopologicalSpace X] {A B : Set X}
    (hA : IsClosed A) (hB : IsClosed B) : IsClosed (A ∩ B) := by
  -- @step ci.def
  rw [← isOpen_compl_iff]
  -- @step ci.dm
  rw [Set.compl_inter]
  -- @step ci.a
  have hA' : IsOpen Aᶜ := hA.isOpen_compl
  -- @step ci.b
  have hB' : IsOpen Bᶜ := hB.isOpen_compl
  -- @step ci.union
  exact hA'.union hB'

end LeanProofLens.ClosedSets

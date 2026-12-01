import Mathlib.Topology.Basic

/-!
# 開集合 2 つの共通部分は開

位相空間の公理（`TopologicalSpace.isOpen_inter`）から来る。
`hs.inter ht` は既存ライブラリの結果 `IsOpen.inter` を適用する一手。
ここで示すのは「2 つ（したがって有限個）」であり、任意個の共通部分については何も言わない。
-/

namespace LeanProofLens.Topology

variable {X : Type*} [TopologicalSpace X]

theorem open_inter {s t : Set X} (hs : IsOpen s) (ht : IsOpen t) : IsOpen (s ∩ t) := by
  -- @step top.lib
  exact hs.inter ht

theorem open_inter_from_axiom {s t : Set X} (hs : IsOpen s) (ht : IsOpen t) :
    IsOpen (s ∩ t) := by
  -- @step top.axiom
  exact TopologicalSpace.isOpen_inter s t hs ht

theorem open_inter3 {s t u : Set X} (hs : IsOpen s) (ht : IsOpen t) (hu : IsOpen u) :
    IsOpen (s ∩ t ∩ u) := by
  -- @step top3.first
  have hst : IsOpen (s ∩ t) := hs.inter ht
  -- @step top3.second
  exact hst.inter hu

end LeanProofLens.Topology

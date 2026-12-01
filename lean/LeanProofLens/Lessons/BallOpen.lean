import Mathlib

/-!
# 距離空間の開球は開集合

開球 B(x, r) = { z | d(z, x) < r }。開集合であるとは「どの点 y のまわりにも、
まるごと入る小さな球 B(y, ε) がある」こと。ε = r − d(y, x) と取り、三角不等式で確かめる。
-/

namespace LeanProofLens.BallOpen

theorem ball_isOpen' {X : Type*} [MetricSpace X] (x : X) (r : ℝ) :
    IsOpen (Metric.ball x r) := by
  -- @step bo.def
  rw [Metric.isOpen_iff]
  -- @step bo.intro
  intro y hy
  -- @step bo.hy
  have hyx : dist y x < r := hy
  -- @step bo.eps
  refine ⟨r - dist y x, ?_, ?_⟩
  · -- @step bo.pos
    linarith
  · -- @step bo.sub
    intro z hz
    -- @step bo.hz
    have hzy : dist z y < r - dist y x := hz
    -- @step bo.show
    show dist z x < r
    -- @step bo.tri
    calc dist z x ≤ dist z y + dist y x := dist_triangle z y x
      _ < (r - dist y x) + dist y x := by linarith
      _ = r := by ring

end LeanProofLens.BallOpen

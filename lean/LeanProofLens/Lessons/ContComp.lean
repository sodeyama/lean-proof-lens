import Mathlib

/-!
# 連続写像の合成は連続

位相空間の間の写像 f が連続とは「開集合の逆像がいつも開集合」。
(g ∘ f)⁻¹(U) = f⁻¹(g⁻¹(U)) なので、g で一回、f で一回、逆像を取ればよい。
-/

namespace LeanProofLens.ContComp

theorem continuous_comp' {X Y Z : Type*} [TopologicalSpace X] [TopologicalSpace Y]
    [TopologicalSpace Z] {f : X → Y} {g : Y → Z}
    (hf : Continuous f) (hg : Continuous g) : Continuous (g ∘ f) := by
  -- @step cc.def
  rw [continuous_def]
  -- @step cc.intro
  intro U hU
  -- @step cc.g
  have hV : IsOpen (g ⁻¹' U) := hg.isOpen_preimage U hU
  -- @step cc.f
  exact hf.isOpen_preimage (g ⁻¹' U) hV

end LeanProofLens.ContComp

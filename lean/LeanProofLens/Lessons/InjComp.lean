import Mathlib

/-!
# 単射の合成は単射

f が単射とは「f a = f b なら a = b」。g ∘ f が単射であることを、
後ろから（結論の側から）apply で g、f の単射性に戻していく。
-/

namespace LeanProofLens.InjComp

theorem injective_comp' {α β γ : Type*} {f : α → β} {g : β → γ}
    (hg : Function.Injective g) (hf : Function.Injective f) : Function.Injective (g ∘ f) := by
  -- @step inj.intro
  intro a b h
  -- @step inj.apply.f
  apply hf
  -- @step inj.apply.g
  apply hg
  -- @step inj.exact
  exact h

end LeanProofLens.InjComp

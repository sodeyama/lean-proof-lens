import Mathlib

/-!
# かつ・または：constructor と rcases

∧ は「両方」。示すときは二つに割り（constructor）、使うときは二つに分けて取り出す（obtain）。
∨ は「どちらか」。示すときはどちらかを選び（left / right）、使うときは場合分けする（rcases）。
-/

namespace LeanProofLens.AndOr

theorem and_swap' (P Q : Prop) : P ∧ Q → Q ∧ P := by
  -- @step ao.and.intro
  intro h
  -- @step ao.and.obtain
  obtain ⟨hp, hq⟩ := h
  -- @step ao.and.constructor
  constructor
  · -- @step ao.and.left
    exact hq
  · -- @step ao.and.right
    exact hp

theorem or_swap' (P Q : Prop) : P ∨ Q → Q ∨ P := by
  -- @step ao.or.intro
  intro h
  -- @step ao.or.cases
  rcases h with hp | hq
  · -- @step ao.or.inl
    right
    exact hp
  · -- @step ao.or.inr
    left
    exact hq

end LeanProofLens.AndOr

import Mathlib

/-!
# ∀ と ∃：intro・use・obtain

∀ を示すときは任意の x を取る（intro）。∀ を使うときは具体的な値を当てる（h x）。
∃ を示すときは証拠を出す（use）。∃ を使うときは証拠に名前を付けて取り出す（obtain）。
-/

namespace LeanProofLens.Quant

theorem forall_and_left {α : Type*} (P Q : α → Prop) : (∀ x, P x ∧ Q x) → ∀ x, P x := by
  -- @step q.all.intro
  intro h x
  -- @step q.all.exact
  exact (h x).1

theorem exists_of_forall (P : ℕ → Prop) (h : ∀ n, P n) : ∃ n, P n := by
  -- @step q.ex.use
  use 0
  -- @step q.ex.exact
  exact h 0

theorem exists_imp_exists (P Q : ℕ → Prop) (hpq : ∀ n, P n → Q n) (h : ∃ n, P n) : ∃ n, Q n := by
  -- @step q.ob.obtain
  obtain ⟨n, hn⟩ := h
  -- @step q.ob.use
  use n
  -- @step q.ob.exact
  exact hpq n hn

end LeanProofLens.Quant

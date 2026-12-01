import Mathlib.Data.Set.Basic

/-!
# 入口：A ∩ B ⊆ A

`intro` と `exact`、仮定の `.1` を順に読むための最小の例。
`-- @step <stepId>` の行は、次の行から次の `@step` までが一つの手であることを示す。
-/

namespace LeanProofLens.Intro

variable {α : Type*}

-- `example` は名前を付けずに証明だけを確認する
example (A B : Set α) : A ∩ B ⊆ A := by
  -- @step in.intro
  intro x hx
  -- @step in.exact
  exact hx.1

end LeanProofLens.Intro

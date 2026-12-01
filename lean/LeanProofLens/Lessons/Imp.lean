import Mathlib

/-!
# 命題と証明：→ と intro

「P ならば Q」を示すには、P を仮定して Q を示す。Lean ではそれが `intro` と `exact`。
証明は「仮定を受け取って結論を返す関数」でもある（`exact hpq hp` は関数を値に当てること）。
-/

namespace LeanProofLens.Imp

theorem imp_self' (P : Prop) : P → P := by
  -- @step imp.self.intro
  intro hp
  -- @step imp.self.exact
  exact hp

theorem const_imp (P Q : Prop) : P → (Q → P) := by
  -- @step imp.k.intro
  intro hp hq
  -- @step imp.k.exact
  exact hp

theorem modus_ponens (P Q : Prop) : (P → Q) → P → Q := by
  -- @step imp.mp.intro
  intro hpq hp
  -- @step imp.mp.exact
  exact hpq hp

end LeanProofLens.Imp

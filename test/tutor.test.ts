import { describe, expect, it } from "vitest";
import { checkGeneratedLean } from "../src/core/generated.ts";
import { findStep } from "../src/core/lesson.ts";
import { buildTutorPrompt, buildTutorRequest, createFixedHintProvider, parseTutorReply } from "../src/core/tutor.ts";
import { lesson, lessons } from "./helpers.ts";

describe("チューターへの依頼", () => {
  it("選択中の stepId と、Lean が出した前後の状態・該当コードを入れる", () => {
    const l = lesson("de-morgan");
    const st = findStep(l, "dm.fwd.notA")!;
    const req = buildTutorRequest(l, st, "この一手を説明して", { requestId: "x" });
    expect(req.stepId).toBe("dm.fwd.notA");
    expect(req.goalsBefore).toEqual(st.proof.goalsBefore.map((g) => g.pp));
    expect(req.goalsAfter).toEqual([]);
    expect(req.code).toContain("exact h (Or.inl hA)");
    expect(req.mode).toBe("explain");
    const prompt = buildTutorPrompt(req);
    expect(prompt).toContain("dm.fwd.notA");
    expect(prompt).toContain("Lean が出した前の状態（確認済み）");
    expect(buildTutorRequest(l, st, "答えは言わずヒントだけ", { requestId: "y" }).mode).toBe("hint");
  });

  it("返答の知らない stepId と許可外の操作は捨てる", () => {
    const l = lesson("de-morgan");
    const r = parseTutorReply(
      { answer: "ok", reading: null, reason: "", hint: null, refs: ["dm.ext", "ghost"], tex: ["a", "b", "c", "d"], lean: null, suggest: { name: "go_to_step", stepId: "ghost" } },
      l,
    );
    expect(r.refs).toEqual(["dm.ext"]);
    expect(r.tex).toHaveLength(3);
    expect(r.suggest).toBeNull();
    expect(r.reason).toBeNull();
    expect(() => parseTutorReply({}, l)).toThrow();
  });

  it("固定ヒントは AI と表示しない・外部に送らない", async () => {
    const p = createFixedHintProvider((id) => lessons().find((l) => l.content.id === id));
    expect(p.isAI).toBe(false);
    expect(p.external).toBe(false);
    const l = lesson("intro-inter-subset");
    const r = await p.ask(buildTutorRequest(l, l.steps[1]!, "答えは言わずヒントだけ", { requestId: "z" }));
    expect(r.answer).toBe(l.steps[1]!.content.hints[0]);
    expect(r.lean).toBeNull();
  });
});

describe("AI が作った Lean の例の事前検査", () => {
  it.each([
    ["#eval IO.println 1\nexample : True := trivial", false],
    ["import Mathlib.Data.Set.Basic\nexample : True := by sorry", false],
    ["import Std.Foo\nexample : True := trivial", false],
    ["axiom bad : False\nexample : False := bad", false],
    ["run_cmd pure ()\nexample : True := trivial", false],
    ["import Mathlib.Data.Set.Basic\nexample (A B : Set Nat) : A ∩ B ⊆ A := by\n  -- @step g1\n  intro x hx\n  exact hx.1", true],
  ])("%s", (code, ok) => expect(checkGeneratedLean(code).ok).toBe(ok));

  it("import が無ければ import Mathlib を足す", () => {
    const r = checkGeneratedLean("example : True := trivial");
    expect(r.ok && r.code.startsWith("import Mathlib\n")).toBe(true);
  });
});

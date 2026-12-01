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

describe("解説の道のり（ツアー）", () => {
  it("範囲外の行番号は行を指さない段にし、学習者のコードを指すのは練習中だけ", async () => {
    const { parseTour } = await import("../src/core/tour.ts");
    const t = parseTour(
      { target: "practice", steps: [
        { title: "a", explain: "x", start_line: 999, end_line: 999, goals: "none", tex: null },
        { title: "b", explain: "y", start_line: 3, end_line: 2, goals: "after", tex: "x" },
        { title: "c", explain: "", start_line: 1, end_line: 1, goals: "none", tex: null },
      ] },
      { lessonLines: 50, practiceLines: null },
    )!;
    expect(t.target).toBe("lesson");
    expect(t.steps.length).toBe(2);
    expect(t.steps[0]!.focus).toEqual({ kind: "none" });
    expect(t.steps[1]!.focus).toEqual({ kind: "lines", start: 3, end: 3 });
  });

  it("固定ヒントの説明は、教材の説明から段を作る（AI ではない）", async () => {
    const { fixedTour } = await import("../src/core/tour.ts");
    const l = lessons()[1]!;
    const t = fixedTour(l.steps[0]!);
    expect(t.steps.map((s) => s.title)).toContain("前の状態");
    expect(t.steps[0]!.focus).toEqual({ kind: "lines", start: l.steps[0]!.proof.range.start.line, end: l.steps[0]!.proof.range.end.line });
  });
});

describe("解説の段で行の一部分を指す", () => {
  it("指した部分がその行に実在するときだけ使う", async () => {
    const { parseTour } = await import("../src/core/tour.ts");
    const src = "a\ntheorem t (A B : Set α) : A ⊆ A := by\n";
    const t = parseTour(
      { target: "lesson", steps: [
        { title: "x", explain: "x", start_line: 2, end_line: 2, focus_text: "(A B : Set α)", goals: "none", tex: null },
        { title: "y", explain: "y", start_line: 2, end_line: 2, focus_text: "存在しない", goals: "none", tex: null },
      ] },
      { lessonLines: 3, practiceLines: null, lessonSource: src },
    )!;
    expect(t.steps[0]!.focus).toEqual({ kind: "lines", start: 2, end: 2, text: "(A B : Set α)" });
    expect(t.steps[1]!.focus).toEqual({ kind: "lines", start: 2, end: 2 });
  });
});

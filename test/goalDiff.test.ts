import { describe, expect, it } from "vitest";
import { diffGoals } from "../src/core/goalDiff.ts";
import { initialState, reduce } from "../src/core/state.ts";
import { lesson, lessons } from "./helpers.ts";

const g = (target: string, hyps: [string, string][] = []) => ({ case: null, hyps: hyps.map(([name, type]) => ({ name, type, inaccessible: false })), target, pp: "" });

describe("前後の状態の差分", () => {
  it("消えたゴール・出たゴール・増えた仮定に印を付け、一言でまとめる", () => {
    const d = diffGoals([g("¬x ∈ A ∧ ¬x ∈ B", [["h", "P"]])], [g("¬x ∈ A", [["h", "P"]]), g("¬x ∈ B", [["h", "P"], ["hA", "x ∈ A"]])]);
    expect(d.before[0]!.mark).toBe("gone");
    expect(d.after.map((x) => x.mark)).toEqual(["new", "new"]);
    expect(d.after[1]!.hyps.find((h) => h.hyp.name === "hA")!.mark).toBe("new");
    expect(d.after[1]!.hyps.find((h) => h.hyp.name === "h")!.mark).toBe("same");
    expect(d.summary).toBe("ゴールが 1 つから 2 つになった・仮定 hA が増えた");
  });

  it("閉じたとき", () => {
    expect(diffGoals([g("P")], []).summary).toBe("ゴールが閉じた");
  });

  it("教材の実際の手でも差分が取れる（ext x で x が増える）", () => {
    const l = lesson("de-morgan");
    const s = l.steps[0]!;
    const d = diffGoals(s.proof.goalsBefore, s.proof.goalsAfter);
    expect(d.summary).toContain("x");
  });
});

describe("確認の質問", () => {
  it("返答に確認の質問があれば覚え、check_clear でとばす", () => {
    const l = lesson("de-morgan");
    const reply = { answer: "a", reading: null, reason: null, hint: null, refs: [], tex: [], lean: null, suggest: null, check: "なぜ二つに割れる？" };
    let s = reduce(initialState(lessons().indexOf(l)), { type: "tutor_reply", requestId: "r1", lessonId: l.content.id, stepId: l.steps[0]!.stepId, reply, source: "x", isAI: true }, lessons());
    expect(s.check?.question).toBe("なぜ二つに割れる？");
    s = reduce(s, { type: "check_clear" }, lessons());
    expect(s.check).toBeNull();
  });
});

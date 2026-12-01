import { describe, expect, it } from "vitest";
import { initialState, reduce, type Action, type ViewState } from "../src/core/state.ts";
import type { TutorReply } from "../src/core/tutor.ts";
import { lessons } from "./helpers.ts";

const reply: TutorReply = { answer: "a", reading: null, reason: null, hint: null, refs: [], tex: [], lean: null, suggest: { name: "go_to_step", stepId: "dm.ext" } };

const DM = () => lessons().findIndex((l) => l.content.id === "de-morgan");
function run(actions: Action[], start = DM()): ViewState {
  return actions.reduce((s, a) => reduce(s, a, lessons()), initialState(start));
}

describe("選択状態", () => {
  it("古い依頼への返答が後から届いても、画面は動かない", () => {
    const s = run([
      { type: "command", command: { name: "next_step" } },
      { type: "tutor_request", requestId: "r1", lessonId: "de-morgan", stepId: "dm.unfold", question: "この一手を説明して" },
      { type: "command", command: { name: "next_step" } },
      { type: "command", command: { name: "next_step" } },
      { type: "tutor_reply", requestId: "r1", lessonId: "de-morgan", stepId: "dm.unfold", reply, source: "fake", isAI: true },
    ]);
    expect(s.stepIndex).toBe(3);
    const last = s.chat.at(-1)!;
    expect(last.stepId).toBe("dm.unfold");
    expect(s.pending).toBeNull();
  });

  it("別の依頼が進行中なら、古い返答で pending を消さない", () => {
    const s = run([
      { type: "tutor_request", requestId: "r1", lessonId: "de-morgan", stepId: "dm.ext", question: "q1" },
      { type: "tutor_request", requestId: "r2", lessonId: "de-morgan", stepId: "dm.ext", question: "q2" },
      { type: "tutor_reply", requestId: "r1", lessonId: "de-morgan", stepId: "dm.ext", reply, source: "fake", isAI: true },
    ]);
    expect(s.pending?.requestId).toBe("r2");
  });

  it("一つ戻ると、一手・Lean のカーソル・図の強調がそろって戻り、履歴でも戻れる", () => {
    const s1 = run([
      { type: "command", command: { name: "next_step" } },
      { type: "command", command: { name: "next_step" } },
      { type: "command", command: { name: "highlight_diagram" } },
      { type: "move_line", delta: 1 },
    ]);
    const s2 = reduce(s1, { type: "command", command: { name: "previous_step" } }, lessons());
    expect(s2.stepIndex).toBe(s1.stepIndex - 1);
    expect(s2.leanLine).toBeNull();
    expect(s2.diagramEmphasis).toBeNull();
    const s3 = reduce(s2, { type: "command", command: { name: "history_back" } }, lessons());
    expect(s3.stepIndex).toBe(s1.stepIndex);
  });

  it("端では動かず、会話には残さず短い知らせを出す", () => {
    const s = run([{ type: "command", command: { name: "previous_step" } }]);
    expect(s.stepIndex).toBe(0);
    expect(s.notice?.text).toMatch(/最初/);
    expect(s.chat.length).toBe(0);
  });

  it("解説の道のり付きの返答は、その場でツアーを開く（選択中の一手は動かさない）。段を進め、手を移ると閉じる", () => {
    const l = lessons()[DM()]!;
    const tour = { target: "lesson" as const, steps: [
      { title: "a", explain: "x", focus: { kind: "lines" as const, start: 21, end: 21 }, tex: null },
      { title: "b", explain: "y", focus: { kind: "goals" as const, which: "after" as const }, tex: null },
    ] };
    const reply = { answer: "要約", reading: null, reason: null, hint: null, refs: [], tex: [], lean: null, suggest: null, tour };
    let s = run([
      { type: "open_lesson", lessonIndex: DM() },
      { type: "tutor_request", requestId: "r1", lessonId: l.content.id, stepId: l.steps[0]!.stepId, question: "q" },
      { type: "tutor_reply", requestId: "r1", lessonId: l.content.id, stepId: l.steps[0]!.stepId, reply, source: "fake", isAI: true },
    ]);
    expect(s.tour).toEqual({ requestId: "r1", lessonId: l.content.id, index: 0 });
    expect(s.stepIndex).toBe(0);
    s = reduce(s, { type: "tour_move", delta: 1 }, lessons());
    expect(s.tour?.index).toBe(1);
    s = reduce(s, { type: "tour_move", delta: 1 }, lessons());
    expect(s.tour?.index).toBe(1);
    expect(s.notice?.text).toMatch(/ここまで/);
    s = reduce(s, { type: "command", command: { name: "next_step" } }, lessons());
    expect(s.tour).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { initialState, reduce, type Action, type ViewState } from "../src/core/state.ts";
import type { TutorReply } from "../src/core/tutor.ts";
import { lessons } from "./helpers.ts";

const reply: TutorReply = { answer: "a", reading: null, reason: null, hint: null, refs: [], tex: [], lean: null, suggest: { name: "go_to_step", stepId: "dm.ext" } };

function run(actions: Action[], start = 1): ViewState {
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

  it("端では動かず案内を出す", () => {
    const s = run([{ type: "command", command: { name: "previous_step" } }]);
    expect(s.stepIndex).toBe(0);
    expect(s.chat.at(-1)!.text).toMatch(/最初/);
  });
});

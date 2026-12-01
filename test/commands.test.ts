import { describe, expect, it } from "vitest";
import { parseInput, validateCommand } from "../src/core/commands.ts";
import { lesson } from "./helpers.ts";

const dm = () => lesson("de-morgan");
const cmd = (t: string) => {
  const p = parseInput(t, dm());
  return p.kind === "command" ? p.command : p.kind;
};

describe("音声・テキストの操作（allowlist）", () => {
  it.each([
    ["次の一手", { name: "next_step" }],
    ["次の一手。", { name: "next_step" }],
    ["次の言って", { name: "next_step" }],
    ["次へ進んでください", { name: "next_step" }],
    ["一つ戻って", { name: "previous_step" }],
    ["ひとつ前に戻って", { name: "previous_step" }],
    ["図を強調して", { name: "highlight_diagram" }],
    ["ステップ3へ", { name: "go_to_step", stepId: "dm.split" }],
    ["3番に移動", { name: "go_to_step", stepId: "dm.split" }],
    ["/go dm.bwd.cases", { name: "go_to_step", stepId: "dm.bwd.cases" }],
    ["履歴を戻して", { name: "history_back" }],
    ["/diagram outside", { name: "highlight_diagram", regionId: "outside" }],
  ])("%s", (text, want) => expect(cmd(text)).toEqual(want));

  it("存在しない stepId・領域は拒否する", () => {
    expect(parseInput("ステップ99へ", dm()).kind).toBe("reject");
    expect(parseInput("/go nope", dm()).kind).toBe("reject");
    expect(parseInput("/diagram moon", dm()).kind).toBe("reject");
    expect(validateCommand({ name: "go_to_step", stepId: "nope" }, dm()).ok).toBe(false);
    expect(validateCommand({ name: "rm_rf" }, dm()).ok).toBe(false);
  });

  it("質問はそのまま質問になる", () => {
    for (const q of ["ここ、何を証明してる？", "なぜここで“または”が“かつ”になる？", "答えは言わずヒントだけ", "この一手を説明して"]) {
      expect(parseInput(q, dm()).kind).toBe("question");
    }
  });

  it("移動と質問が混ざると聞き返す", () => {
    const p = parseInput("次の一手を説明して", dm());
    expect(p.kind).toBe("clarify");
    if (p.kind === "clarify") {
      expect(p.options[0]!.parsed).toEqual({ kind: "command", command: { name: "next_step" } });
      expect(p.options[1]!.parsed.kind).toBe("question");
    }
  });
});

describe("番号での移動は、いまの定理の中の番号", () => {
  it("2 つ目の定理を見ているときの /go 2 は、その定理の 2 手目。定理の手の数を超えたら拒否する", () => {
    const l = dm();
    expect(parseInput("/go 2", l, 11)).toEqual({ kind: "command", command: { name: "go_to_step", stepId: l.steps[12]!.stepId } });
    expect(parseInput("/go 2", l, 0)).toEqual({ kind: "command", command: { name: "go_to_step", stepId: l.steps[1]!.stepId } });
    expect(parseInput("/go 9", l, 11).kind).toBe("reject"); // 2 つ目の定理は 8 手
  });
});

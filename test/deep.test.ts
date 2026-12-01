import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { definitionsIn } from "../src/core/definitions.ts";
import { createChatLog } from "../src/node/chatLog.ts";
import { lensItems } from "../src/core/lens.ts";
import { lesson, lessons } from "./helpers.ts";

describe("レンズの候補と定義", () => {
  it("コードやゴールに出てくる定義を見つける", () => {
    expect(definitionsIn("⊢ IsOpen (Metric.ball x r)").map((d) => d.key)).toEqual(["open", "ball"]);
    expect(definitionsIn("hf : Function.Surjective f").map((d) => d.key)).toEqual(["surjective"]);
  });

  it("いまの手のタクティク・名前を、寄れる候補に並べ、名前の意味を辞書から引く", () => {
    const l = lesson("de-morgan");
    const items = lensItems({ kind: "step", index: 1 }, { lessons: lessons(), lesson: l, infos: {} }, 1); // simp only [mem_compl_iff, …]
    expect(items.some((i) => i.kind === "focus" && i.focus.kind === "tactic" && i.focus.name === "simp only")).toBe(true);
    const n = items.find((i) => i.kind === "focus" && i.focus.kind === "name" && i.focus.name === "mem_compl_iff");
    expect(n?.kind === "focus" && n.note).toContain("x ∉ A");
  });
});

describe("会話を手元に残す", () => {
  it("発言を chat.jsonl に、Lean の例を examples に書く", () => {
    process.env.LPL_DATA_DIR = mkdtempSync(join(tmpdir(), "lpl-chat-"));
    try {
      const log = createChatLog(new Date("2026-12-01T08:00:00Z"));
      log.write({ role: "user", text: "なぜ？", lessonId: "de-morgan", stepId: "dm.ext" });
      log.write({ role: "tutor", text: "答え", lessonId: "de-morgan", stepId: "dm.ext", reply: { lean: { code: "example : True := trivial", purpose: "例" } } });
      const lines = readFileSync(join(log.dir, "chat.jsonl"), "utf8").trim().split("\n");
      expect(lines.length).toBe(2);
      expect(JSON.parse(lines[0]!).text).toBe("なぜ？");
      expect(readdirSync(join(log.dir, "examples"))).toEqual(["1.lean"]);
    } finally {
      delete process.env.LPL_DATA_DIR;
    }
  });
});

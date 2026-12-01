import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { definitionsIn } from "../src/core/definitions.ts";
import { createChatLog } from "../src/node/chatLog.ts";
import { deepItems } from "../src/tui/deepPane.ts";
import { lesson, lessons } from "./helpers.ts";

describe("深掘りと定義", () => {
  it("コードやゴールに出てくる定義を見つける", () => {
    expect(definitionsIn("⊢ IsOpen (Metric.ball x r)").map((d) => d.key)).toEqual(["open", "ball"]);
    expect(definitionsIn("hf : Function.Surjective f").map((d) => d.key)).toEqual(["surjective"]);
  });

  it("いまの手のタクティク・名前を一覧し、名前の意味を辞書から引く", () => {
    const l = lesson("de-morgan");
    const items = deepItems(lessons(), l, 1); // simp only [mem_compl_iff, …]
    expect(items.some((i) => i.kind === "tactic" && i.name === "simp only")).toBe(true);
    const n = items.find((i) => i.kind === "name" && i.name === "mem_compl_iff");
    expect(n && n.kind === "name" && n.meaning).toContain("x ∉ A");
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

import { describe, expect, it } from "vitest";
import { normalizeTranscript, speechHints, speechText, texToSpeech } from "../src/core/speech.ts";
import { lesson } from "./helpers.ts";

describe("音声", () => {
  it("音声認識が間違えやすい数学の言葉を直す（実際の誤りから）", () => {
    expect(normalizeTranscript("ここで和集号の補修号が共通部分になるのはなぜですか")).toBe("ここで和集合の補集合が共通部分になるのはなぜですか");
    expect(normalizeTranscript("和集号の補収号")).toBe("和集合の補集合");
    expect(normalizeTranscript("次の言って")).toBe("次の一手");
    expect(normalizeTranscript("集合と開集号")).toBe("集合と開集合");
  });

  it("認識の手がかりに教材の言葉を含める", () => {
    const h = speechHints(lesson("de-morgan").content);
    expect(h).toContain("和集合");
    expect(h).toContain("任意の点 x で両辺の所属を比べる");
    expect(h.length).toBeLessThanOrEqual(100);
  });

  it("読み上げでは TeX の記号を日本語に近づける", () => {
    expect(texToSpeech("(A \\cup B)^c")).toContain("補集合");
    expect(speechText("点 $x \\in A$ を取る")).toBe("点 x は次に属する A を取る");
    expect(speechText("$x \\notin A$")).not.toContain("\\");
  });
});

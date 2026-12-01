import { EventEmitter } from "node:events";
import { describe, expect, it } from "vitest";
import { createGeminiSpeaker, redact, synthesize, trimForSpeech } from "../src/node/geminiTts.ts";

const FAKE_KEY = "test-not-a-real-key-0123456789";

function fakeFetch(respond: (url: string, init: RequestInit) => Response) {
  const calls: { url: string; init: RequestInit }[] = [];
  const f = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return respond(url, init);
  }) as unknown as typeof fetch;
  return { f, calls };
}

const audioResponse = () =>
  new Response(JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { mimeType: "audio/wav", data: Buffer.from("RIFFxxxx").toString("base64") } }] } }] }), { status: 200 });

describe("Gemini の読み上げ（鍵の扱い）", () => {
  it("鍵はヘッダー x-goog-api-key にだけ載せ、URL と本文には載せない。数学アプリと同じモデル・声", async () => {
    const { f, calls } = fakeFetch(audioResponse);
    const wav = await synthesize("次の一手", { apiKey: () => FAKE_KEY, fetch: f });
    expect(wav.toString()).toBe("RIFFxxxx");
    const c = calls[0]!;
    expect(c.url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash-tts:generateContent");
    expect(c.url).not.toContain(FAKE_KEY);
    expect(String(c.init.body)).not.toContain(FAKE_KEY);
    expect((c.init.headers as Record<string, string>)["x-goog-api-key"]).toBe(FAKE_KEY);
    const body = JSON.parse(String(c.init.body));
    expect(body.generationConfig.speechConfig.voiceConfig.voice).toBe("Charon");
    expect(body.generationConfig.responseModalities).toEqual(["AUDIO"]);
  });

  it("失敗の文に鍵を出さない（相手が鍵を返してきても伏せる）", async () => {
    const { f } = fakeFetch(() => new Response(`API key not valid: ${FAKE_KEY}`, { status: 400 }));
    const err = await synthesize("x", { apiKey: () => FAKE_KEY, fetch: f }).catch((e: Error) => e.message);
    expect(err).toContain("鍵が正しくありません");
    expect(err).not.toContain(FAKE_KEY);
    expect(redact(`x ${FAKE_KEY} AIza${"a".repeat(35)}`, FAKE_KEY)).not.toMatch(/test-not-a-real|AIza/);
  });

  it("鍵が無ければ送らずに理由を返す", async () => {
    const { f, calls } = fakeFetch(audioResponse);
    await expect(synthesize("x", { apiKey: () => undefined, fetch: f })).rejects.toThrow(/GEMINI_API_KEY/);
    expect(calls.length).toBe(0);
  });

  it("作った音声を再生し、読み終えたら知らせる。先読みした文は二度作らない。再生後に一時ファイルを消す", async () => {
    const { f, calls } = fakeFetch(audioResponse);
    const played: string[] = [];
    const sp = createGeminiSpeaker({
      apiKey: () => FAKE_KEY,
      fetch: f,
      play: (p) => {
        played.push(p);
        const proc = new EventEmitter() as unknown as import("node:child_process").ChildProcess;
        setTimeout(() => proc.emit("close", 0, null), 10);
        (proc as unknown as { kill: () => void }).kill = () => {};
        return proc;
      },
    });
    sp.prefetch!("一段目");
    const done = new Promise<void>((r) => sp.speak("一段目", r));
    await done;
    expect(calls.length).toBe(1);
    expect(played.length).toBe(1);
    const { existsSync } = await import("node:fs");
    expect(existsSync(played[0]!)).toBe(false);
  });

  it("長すぎる文は文の切れ目で短くする", () => {
    const t = "あ".repeat(300) + "。" + "い".repeat(300);
    expect(trimForSpeech(t).endsWith("。")).toBe(true);
  });
});

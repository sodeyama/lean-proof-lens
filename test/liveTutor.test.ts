/**
 * 声のチューター（Gemini Live）：道具の答え（画面・検索・本文・定義）と、接続（偽の WebSocket と音の補助コマンド）
 */
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import type { ChildProcess } from "node:child_process";
import { describe, expect, it } from "vitest";
import { LIVE_TOOLS, liveSystemText, runLiveTool, screenBlocks, searchLessons, STOP_TEXT, type LiveStatus } from "../src/core/liveTutor.ts";
import { openLiveSession } from "../src/node/geminiLive.ts";
import { lessons } from "./helpers.ts";

const all = lessons();
const at = (id: string) => all.findIndex((l) => l.content.id === id);

describe("声のチューターの道具", () => {
  it("read_current：式のページなら式・部品・道筋と、いまの手の Lean・前後のゴール・紙の文を返す", () => {
    const r = runLiveTool("read_current", {}, { lessons: all, lessonIndex: at("deriv-square"), stepIndex: 0, focus: "全容" }) as Record<string, any>;
    expect(r.lesson.id).toBe("deriv-square");
    expect(r.page.kind).toBe("formula");
    expect(r.page.route.map((x: { expr: string }) => x.expr)).toContain("= 2x + h");
    expect(r.step.lean).toContain("rw [div_eq_iff hh]");
    expect(r.step.goalsAfter[0]).toContain("(2 * x + h) * h");
  });

  it("search_lessons：全教材と定義集を検索する。read_lesson で手を詳しく読める", () => {
    const hits = searchLessons("差分商", all);
    expect(hits.some((h) => h.lessonId === "deriv-square")).toBe(true);
    expect(searchLessons("単射", all).some((h) => h.title.startsWith("定義："))).toBe(true);
    const r = runLiveTool("read_lesson", { lessonId: "metropolis-hastings", stepId: "mh.comm" }, { lessons: all, lessonIndex: 0, stepIndex: 0 }) as Record<string, any>;
    expect(r.step.lean).toContain("min_comm");
    expect(runLiveTool("read_lesson", { lessonId: "nope" }, { lessons: all, lessonIndex: 0, stepIndex: 0 })).toHaveProperty("error");
  });

  it("read_definition：定義集と、手元にある Lean の #check・#print を返す", () => {
    const r = runLiveTool("read_definition", { name: "単射" }, { lessons: all, lessonIndex: 0, stepIndex: 0, infos: { "Function.Injective": { resolved: "Function.Injective", kind: "def", check: "Function.Injective : (α → β) → Prop", print: "def …" } } }) as Record<string, any>;
    expect(r.definitions[0].title).toBe("単射");
    const lean = runLiveTool("read_definition", { name: "Injective" }, { lessons: all, lessonIndex: 0, stepIndex: 0, infos: { "Function.Injective": { resolved: "Function.Injective", kind: "def", check: "Function.Injective : (α → β) → Prop", print: null } } }) as Record<string, any>;
    expect(lean.lean.check).toContain("Function.Injective");
  });

  it("指示には答え方の順（画面 → 検索 → 一般の知識）と割り込みの決まりがあり、道具は 6 つ", () => {
    const sys = liveSystemText({ lessons: all, lessonIndex: at("wishart"), stepIndex: 0 });
    expect(sys).toContain("read_current");
    expect(sys).toContain("search_lessons");
    expect(sys).toContain(STOP_TEXT);
    expect(sys).toContain("ウィシャート");
    expect(LIVE_TOOLS[0]!.functionDeclarations.map((f) => f.name)).toEqual(["read_current", "search_lessons", "read_lesson", "read_definition", "show_on_screen", "go_to"]);
  });

  it("画面に出す Markdown を、見出し・文・別行の数式・コードに分ける", () => {
    expect(screenBlocks("## 差分商\n割線の傾き $h$\n$$\n\\frac{a}{h}\n$$\n$$x^2$$\n```lean\nring\n```")).toEqual([
      { kind: "heading", text: "差分商" },
      { kind: "text", text: "割線の傾き $h$" },
      { kind: "math", tex: "\\frac{a}{h}" },
      { kind: "math", tex: "x^2" },
      { kind: "code", lang: "lean", text: "ring" },
    ]);
  });
});

/** 偽の WebSocket：送ったものを記録し、届いたことにする */
class FakeWS {
  static last: FakeWS;
  sent: any[] = [];
  readyState = 1;
  binaryType = "";
  onopen?: () => void;
  onmessage?: (ev: { data: string }) => void;
  onclose?: (ev: { code: number; reason: string }) => void;
  onerror?: () => void;
  constructor(public url: string, public init: { headers: Record<string, string> }) {
    FakeWS.last = this;
    setTimeout(() => this.onopen?.(), 0);
  }
  send(s: string) { this.sent.push(JSON.parse(s)); }
  close() { this.readyState = 3; }
  push(m: unknown) { this.onmessage?.({ data: JSON.stringify(m) }); }
}

function fakeDuplex() {
  const proc = new EventEmitter() as unknown as ChildProcess & { lines: any[] };
  const stdin = new PassThrough();
  const stdout = new PassThrough();
  const lines: any[] = [];
  stdin.on("data", (b) => String(b).split("\n").filter(Boolean).forEach((l) => lines.push(JSON.parse(l))));
  Object.assign(proc, { stdin, stdout, stderr: new PassThrough(), lines, kill: () => true });
  return proc;
}
const tick = () => new Promise((r) => setTimeout(r, 10));

describe("声のチューターの接続", () => {
  it("キーはヘッダーで送り、URL に載せない。マイクの音を流し、声を鳴らし、割り込まれたら声を捨てる。道具を呼ぶ", async () => {
    const d = fakeDuplex();
    const statuses: LiveStatus[] = [];
    const users: string[] = [];
    const tools: string[] = [];
    const s = openLiveSession(
      { apiKey: () => "secret-key", system: () => "SYS", WebSocketImpl: FakeWS as unknown as typeof WebSocket, spawnDuplex: () => d },
      { onUser: (t) => users.push(t), onTutor: () => {}, runTool: (n) => (tools.push(n), { ok: true }), onStatus: (st) => statuses.push(st) },
    );
    await tick();
    const ws = FakeWS.last;
    expect(ws.url).not.toContain("secret-key");
    expect(ws.init.headers["x-goog-api-key"]).toBe("secret-key");
    expect(ws.sent[0].setup.systemInstruction.parts[0].text).toBe("SYS");
    ws.push({ setupComplete: {} });
    (d.stdout as PassThrough).write(`${JSON.stringify({ type: "audio", pcm: "AAAA" })}\n`);
    await tick();
    expect(ws.sent.at(-1)).toEqual({ realtimeInput: { audio: { data: "AAAA", mimeType: "audio/pcm;rate=16000" } } });
    ws.push({ serverContent: { inputTranscription: { text: "差分商って？" } } });
    ws.push({ serverContent: { modelTurn: { parts: [{ inlineData: { data: "BBBB" } }] } } });
    await tick();
    expect(users).toContain("差分商って？");
    expect((d as any).lines.at(-1)).toEqual({ type: "play", pcm: "BBBB" });
    expect(s.speaking).toBe(true);
    ws.push({ serverContent: { interrupted: true } });
    await tick();
    expect((d as any).lines.at(-1)).toEqual({ type: "clear" });
    expect(s.speaking).toBe(false);
    ws.push({ toolCall: { functionCalls: [{ id: "c1", name: "read_current", args: {} }] } });
    await tick();
    expect(tools).toEqual(["read_current"]);
    expect(ws.sent.at(-1).toolResponse.functionResponses[0]).toEqual({ id: "c1", name: "read_current", response: { result: { ok: true } } });
    expect(statuses).toEqual(expect.arrayContaining(["connecting", "listening", "speaking", "thinking"]));
    s.close();
  });

  it("Esc（stop）：声を捨て、Live に止める合図を送り、止まる前の答えの残りは鳴らさない", async () => {
    const d = fakeDuplex();
    const s = openLiveSession(
      { apiKey: () => "k", system: () => "", WebSocketImpl: FakeWS as unknown as typeof WebSocket, spawnDuplex: () => d },
      { onUser: () => {}, onTutor: () => {}, runTool: () => ({}), onStatus: () => {} },
    );
    await tick();
    const ws = FakeWS.last;
    ws.push({ setupComplete: {} });
    ws.push({ serverContent: { modelTurn: { parts: [{ inlineData: { data: "A1" } }] } } });
    s.stop();
    expect((d as any).lines.at(-1)).toEqual({ type: "clear" });
    expect(ws.sent.at(-1).clientContent.turns[0].parts[0].text).toBe(STOP_TEXT);
    ws.push({ serverContent: { modelTurn: { parts: [{ inlineData: { data: "A2" } }] } } });
    await tick();
    expect((d as any).lines.some((l: any) => l.pcm === "A2")).toBe(false);
    ws.push({ serverContent: { turnComplete: true } });
    ws.push({ serverContent: { modelTurn: { parts: [{ inlineData: { data: "A3" } }] } } });
    await tick();
    expect((d as any).lines.some((l: any) => l.pcm === "A3")).toBe(true); // 止めた後の新しい答えは鳴らす
    s.close();
  });
});

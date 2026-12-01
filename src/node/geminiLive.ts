/**
 * 声のチューター：Gemini Live（WebSocket）と、音の出入り口 lpl-duplex（macOS、エコーキャンセル付き）をつなぐ（Node 専用）。
 *
 * - キーはヘッダー x-goog-api-key で渡す（URL・引数・ログに載せない）。値はこのプロセスのメモリにだけある（secrets.ts）。
 * - マイクの音（16kHz）をそのまま Live に流す。話し始めの検出は Live がする（話しかけると interrupted が届く）。
 * - interrupted が届いたら、鳴らしている声と、まだ鳴らしていない声を捨てる（割り込み）。
 * - Esc（stop）では、手元の声を止め、Live に「〔止める〕」を送って答えも止める。止める前の答えの残りが届いても流さない。
 * - 道具（function calling）の呼び出しは、runTool に渡して答えを返す。
 */
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { LIVE_MODEL, LIVE_TOOLS, LIVE_VOICE, STOP_TEXT, type LiveHandlers, type LiveSession } from "../core/liveTutor.ts";
import { run } from "./lean.ts";
import { ROOT } from "./paths.ts";
import { commandExists } from "./tutorProviders.ts";

const WS_URL = "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent";
export const DUPLEX_BIN = process.env.LPL_DUPLEX_BIN ?? join(ROOT, "native/bin/lpl-duplex");
const DUPLEX_SRC = join(ROOT, "native/duplex/duplex.swift");

/** 音の出入り口の補助コマンドを、無ければビルドする（swiftc が要る。数十秒） */
export async function ensureDuplexBinary(): Promise<{ ok: boolean; message?: string }> {
  if (existsSync(DUPLEX_BIN)) return { ok: true };
  if (process.platform !== "darwin" || !commandExists("swiftc") || !existsSync(DUPLEX_SRC)) return { ok: false };
  const r = await run("swiftc", ["-O", DUPLEX_SRC, "-o", DUPLEX_BIN], { timeoutMs: 300_000 });
  return r.code === 0 && existsSync(DUPLEX_BIN) ? { ok: true, message: "声の会話の補助コマンドをビルドしました。" } : { ok: false, message: `声の会話の補助コマンドをビルドできませんでした: ${r.stderr.slice(-200)}` };
}

/** WebSocket と補助コマンドは差し替えられる（テスト用） */
export interface LiveDeps {
  apiKey: () => string | undefined;
  system: () => string;
  WebSocketImpl?: typeof WebSocket;
  spawnDuplex?: () => ChildProcess;
  model?: string;
  voice?: string;
}

export function openLiveSession(deps: LiveDeps, h: LiveHandlers): LiveSession {
  const key = deps.apiKey();
  if (!key) throw new Error("GEMINI_API_KEY がありません（npm run start:gemini で 1Password から読む）");
  const WS = deps.WebSocketImpl ?? WebSocket;
  // Node の WebSocket（undici）はヘッダーを渡せる。キーは URL に載せない
  const ws = new (WS as unknown as new (url: string, init: unknown) => WebSocket)(WS_URL, { headers: { "x-goog-api-key": key } });
  // 届いた順に処理する（Blob だと読み出しを待つ間に順が入れ替わり、声の切れ端の順がずれる）
  ws.binaryType = "arraybuffer";
  let ready = false;
  let closed = false;
  let speaking = false;
  /** Esc で止めた後、止まる前の答えの残りを流さない（interrupted か turnComplete まで） */
  let stopping = false;
  let userBuf = "";
  /** 道具を呼んだ後、まだ答え（声・文字）が出ていない。この間の turnComplete は道具の呼び出しの区切りなので、答えの終わりにしない */
  let afterTool = false;
  h.onStatus("connecting");

  const duplex = (deps.spawnDuplex ?? (() => spawn(DUPLEX_BIN, [], { stdio: ["pipe", "pipe", "pipe"] })))();
  const toDuplex = (o: unknown) => {
    if (duplex.stdin?.writable) duplex.stdin.write(`${JSON.stringify(o)}\n`);
  };
  const send = (o: unknown) => {
    if (ready && ws.readyState === 1) ws.send(JSON.stringify(o));
  };
  const clearVoice = () => {
    toDuplex({ type: "clear" });
    speaking = false;
  };

  createInterface({ input: duplex.stdout! }).on("line", (line) => {
    let m: { type?: string; pcm?: string; db?: number; message?: string };
    try {
      m = JSON.parse(line);
    } catch {
      return;
    }
    if (m.type === "audio" && m.pcm) send({ realtimeInput: { audio: { data: m.pcm, mimeType: "audio/pcm;rate=16000" } } });
    else if (m.type === "level" && typeof m.db === "number") h.onLevel?.(m.db);
    else if (m.type === "drained" && speaking) {
      speaking = false;
      h.onStatus("listening");
    } else if (m.type === "error") {
      h.onStatus("closed", m.message);
      close();
    }
  });
  duplex.on("exit", () => {
    if (!closed) {
      h.onStatus("closed", "マイクとスピーカーの補助コマンドが終わりました");
      close();
    }
  });

  ws.onopen = () => {
    ws.send(
      JSON.stringify({
        setup: {
          model: deps.model ?? LIVE_MODEL,
          generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: deps.voice ?? LIVE_VOICE } } } },
          systemInstruction: { parts: [{ text: deps.system() }] },
          tools: LIVE_TOOLS,
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          contextWindowCompression: { slidingWindow: {} },
        },
      }),
    );
  };
  ws.onmessage = (ev: MessageEvent) => {
    const raw = typeof ev.data === "string" ? ev.data : Buffer.from(ev.data as ArrayBuffer).toString("utf8");
    let m: Record<string, any>;
    try {
      m = JSON.parse(raw);
    } catch {
      return;
    }
    if (m.setupComplete) {
      ready = true;
      h.onStatus("listening");
      return;
    }
    if (m.toolCall?.functionCalls) {
      afterTool = true;
      h.onStatus("thinking");
      const calls = m.toolCall.functionCalls as { id: string; name: string; args?: Record<string, unknown> }[];
      void Promise.all(
        calls.map(async (fc) => {
          let result: unknown;
          try {
            result = await h.runTool(fc.name, fc.args ?? {});
          } catch (e) {
            result = { error: (e as Error).message };
          }
          return { id: fc.id, name: fc.name, response: { result } };
        }),
      ).then((functionResponses) => send({ toolResponse: { functionResponses } }));
      return;
    }
    if (m.goAway) h.onStatus("closed", "接続の時間が終わります。もう一度 Ctrl+R でつなぎ直してください");
    const sc = m.serverContent;
    if (!sc) return;
    if (sc.interrupted) {
      // 学習者が話し始めた（または止めた）：声を捨てる
      clearVoice();
      stopping = false;
      h.onTurnEnd?.(true);
      h.onStatus("listening");
    }
    if (sc.inputTranscription?.text) {
      userBuf += sc.inputTranscription.text;
      h.onUser(sc.inputTranscription.text, false);
    }
    if (stopping) {
      if (sc.turnComplete) stopping = false;
      return;
    }
    if (sc.modelTurn?.parts || sc.outputTranscription?.text) afterTool = false;
    if (sc.modelTurn?.parts) {
      if (userBuf) {
        h.onUser("", true);
        userBuf = "";
      }
      for (const p of sc.modelTurn.parts as { inlineData?: { data: string; mimeType?: string } }[]) {
        if (p.inlineData?.data) {
          toDuplex({ type: "play", pcm: p.inlineData.data });
          if (!speaking) {
            speaking = true;
            h.onStatus("speaking");
          }
        }
      }
    }
    if (sc.outputTranscription?.text) h.onTutor(sc.outputTranscription.text);
    if (sc.turnComplete && !afterTool) {
      h.onTurnEnd?.(false);
      if (!speaking) h.onStatus("listening");
    }
  };
  ws.onclose = (ev: CloseEvent) => {
    if (!closed) h.onStatus("closed", ready ? undefined : `接続できませんでした（${ev.code} ${ev.reason ?? ""}）`);
    close();
  };
  ws.onerror = () => {};

  function close() {
    if (closed) return;
    closed = true;
    ready = false;
    toDuplex({ type: "quit" });
    setTimeout(() => duplex.kill(), 500).unref?.();
    try {
      ws.close(1000);
    } catch {
      // すでに閉じている
    }
  }

  return {
    sendText(text: string) {
      if (speaking) clearVoice();
      send({ clientContent: { turns: [{ role: "user", parts: [{ text }] }], turnComplete: true } });
      h.onStatus("thinking");
    },
    stop() {
      clearVoice();
      stopping = true;
      send({ clientContent: { turns: [{ role: "user", parts: [{ text: STOP_TEXT }] }], turnComplete: true } });
      h.onTurnEnd?.(true);
      h.onStatus("listening");
    },
    close,
    get speaking() {
      return speaking;
    },
  };
}

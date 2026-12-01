/**
 * 押して話す音声入力と、任意の読み上げ（Node・macOS 専用）。
 * 第一候補は macOS の端末内音声認識（native/listen の lpl-listen。話している途中の文字が流れてくる）。
 * それが無いときは、録音 ffmpeg（avfoundation）と手元の whisper（openai-whisper）で、止めてからまとめて文字にする。
 * どちらも音声は外部に送らない。
 * 録音ファイルと文字起こしは一時フォルダに置き、終わったら消す。
 * Web 版ではブラウザの録音（MediaRecorder）とサーバー側の文字起こしに置き換える。
 */
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { normalizeTranscript } from "../core/speech.ts";
import { run } from "./lean.ts";
import { ROOT } from "./paths.ts";
import { commandExists } from "./tutorProviders.ts";

export interface VoiceSupport {
  input: boolean;
  inputReason: string;
  output: boolean;
  /** 話している途中の文字が出る（端末内音声認識） */
  live: boolean;
}

export const LISTEN_BIN = process.env.LPL_LISTEN_BIN ?? join(ROOT, "native/bin/lpl-listen");
const LISTEN_SRC = join(ROOT, "native/listen/listen.swift");

/** 端末内音声認識の補助コマンドを、無ければビルドする（swiftc が要る。数秒〜数十秒） */
export async function ensureListenBinary(): Promise<{ ok: boolean; message?: string }> {
  if (existsSync(LISTEN_BIN)) return { ok: true };
  if (process.platform !== "darwin" || !commandExists("swiftc") || !existsSync(LISTEN_SRC)) return { ok: false };
  const r = await run("swiftc", ["-O", "-parse-as-library", LISTEN_SRC, "-o", LISTEN_BIN], { timeoutMs: 300_000 });
  return r.code === 0 && existsSync(LISTEN_BIN) ? { ok: true, message: "音声認識の補助コマンドをビルドしました。" } : { ok: false, message: `音声認識の補助コマンドをビルドできませんでした: ${r.stderr.slice(-200)}` };
}

export function detectVoice(): VoiceSupport {
  const output = process.platform === "darwin" && commandExists("say");
  if (process.env.LPL_VOICE !== "whisper" && process.platform === "darwin" && existsSync(LISTEN_BIN)) {
    return { input: true, live: true, output, inputReason: "macOS の端末内音声認識（話しながら文字が出る。音声は外部に送らない）" };
  }
  const ffmpeg = commandExists("ffmpeg");
  const whisper = commandExists(process.env.LPL_WHISPER_BIN ?? "whisper");
  const input = process.platform === "darwin" && ffmpeg && whisper;
  const missing = [!ffmpeg && "ffmpeg", !whisper && "whisper（openai-whisper）"].filter(Boolean).join("・");
  return {
    input,
    live: false,
    inputReason: input
      ? `録音 ffmpeg・文字起こし whisper ${process.env.LPL_WHISPER_MODEL ?? "small"}（手元で処理し、音声は外部に送らない）`
      : process.platform !== "darwin"
        ? "音声入力は macOS のみ対応（未設定）"
        : `音声入力は未設定（${missing} が見つからない）`,
    output,
  };
}

export interface LiveUpdate {
  /** 確定した文字＋途中の文字 */
  text: string;
  /** 入力の大きさ（dB） */
  level?: number;
  /** 録音が始まった（補助コマンドが ready を出した） */
  ready?: boolean;
  /** 聞いている途中で補助コマンドが止まった（理由） */
  ended?: string;
  /** 使っているマイクの名前 */
  device?: string;
}

/**
 * 端末内音声認識で、話している途中の文字を流しながら聞く。
 * start で聞き始め、stop で止めて確定した文字を返す。
 */
export class LiveListener {
  private proc: ChildProcess | null = null;
  private finals = "";
  private partial = "";
  private error = "";
  private ready = false;
  private maxLevel = -120;
  private stopping = false;
  private device = "";
  private done: Promise<void> | null = null;

  get recording(): boolean {
    return this.proc !== null;
  }

  start(onUpdate: (u: LiveUpdate) => void, hints: string[] = []): void {
    if (this.proc) return;
    this.finals = "";
    this.partial = "";
    this.error = "";
    this.ready = false;
    this.maxLevel = -120;
    this.stopping = false;
    this.device = "";
    const mic = process.env.LPL_MIC_NAME;
    const args = ["--locale", process.env.LPL_VOICE_LOCALE ?? "ja-JP", ...(mic ? ["--device", mic] : []), ...hints.flatMap((h) => ["--hint", h])];
    const proc = spawn(LISTEN_BIN, args, { stdio: ["pipe", "pipe", "pipe"] });
    this.proc = proc;
    const text = () => normalizeTranscript(this.finals + this.partial);
    const rl = createInterface({ input: proc.stdout! });
    rl.on("line", (line) => {
      let m: { type?: string; text?: string; db?: number; message?: string; device?: string };
      try {
        m = JSON.parse(line);
      } catch {
        return;
      }
      if (m.type === "partial") {
        this.partial = m.text ?? "";
        onUpdate({ text: text() });
      } else if (m.type === "final") {
        this.finals += m.text ?? "";
        this.partial = "";
        onUpdate({ text: text() });
      } else if (m.type === "level" && typeof m.db === "number") {
        this.maxLevel = Math.max(this.maxLevel, m.db);
        onUpdate({ text: text(), level: m.db });
      } else if (m.type === "ready") {
        this.ready = true;
        this.device = m.device ?? "";
        onUpdate({ text: text(), ready: true, device: this.device });
      } else if (m.type === "error") {
        this.error = m.message ?? "音声認識に失敗しました";
      }
    });
    proc.stderr?.on("data", (d) => (this.error ||= String(d).trim().slice(0, 300)));
    this.done = new Promise((resolve) => {
      proc.on("close", (code, signal) => {
        // 止める前に終わった：理由をすぐ知らせる
        if (!this.stopping) onUpdate({ text: text(), ended: this.error || `音声認識の補助コマンドが終了しました（${code ?? signal}）` });
        resolve();
      });
      proc.on("error", (e) => {
        this.error ||= String(e);
        resolve();
      });
    });
  }

  /** 止めて、確定した文字を返す。失敗したら理由つきで例外 */
  async stop(): Promise<string> {
    const proc = this.proc;
    if (!proc) throw new Error("録音していません");
    this.proc = null;
    this.stopping = true;
    proc.stdin?.end("\n");
    const timer = setTimeout(() => proc.kill("SIGKILL"), 5000);
    await this.done;
    clearTimeout(timer);
    const text = normalizeTranscript(this.finals + this.partial);
    if (!text) throw new Error(this.diagnose());
    return text;
  }

  /** 聞き取れなかった理由の見当（画面に出す） */
  private diagnose(): string {
    if (this.error) return `音声認識に失敗しました: ${this.error}`;
    if (!this.ready) return "マイクの準備が終わる前に止まりました（Ctrl+R の後、「聞いています」が出てから話してください）";
    const lv = Math.round(this.maxLevel);
    const dev = this.device ? `マイク「${this.device}」` : "マイク";
    if (this.maxLevel < -50)
      return `声を聞き取れませんでした。${dev}にほとんど音が届いていません（最大 ${lv} dB）。MacBook を閉じている・別のマイクに向かって話しているなら、LPL_MIC_NAME=EMEET npm start のようにマイクを名前で選んでください（一覧: native/bin/lpl-listen --list-devices）`;
    return `声を聞き取れませんでした（${dev}に音は届いています。最大 ${lv} dB）。もう少しはっきり、マイクの近くで話してみてください`;
  }

  cancel(): void {
    this.stopping = true;
    this.proc?.kill("SIGKILL");
    this.proc = null;
  }
}

/** 文字起こしの手がかり（よく使う言い回し） */
const INITIAL_PROMPT = "次の一手。一つ戻って。図を強調して。ステップ3へ。この一手を説明して。答えは言わずヒントだけ。なぜここで「または」が「かつ」になる？";

export class PushToTalk {
  private proc: ChildProcess | null = null;
  private dir: string | null = null;
  private stderr = "";

  get recording(): boolean {
    return this.proc !== null;
  }

  start(): void {
    if (this.proc) return;
    this.dir = mkdtempSync(join(tmpdir(), "lpl-voice-"));
    this.stderr = "";
    const device = process.env.LPL_MIC ?? ":default";
    this.proc = spawn("ffmpeg", ["-hide_banner", "-loglevel", "error", "-f", "avfoundation", "-i", device, "-ac", "1", "-ar", "16000", "-y", join(this.dir, "in.wav")], {
      stdio: ["pipe", "ignore", "pipe"],
    });
    this.proc.stderr?.on("data", (d) => (this.stderr += d));
    this.proc.on("error", (e) => (this.stderr += String(e)));
  }

  cancel(): void {
    this.proc?.kill("SIGKILL");
    this.proc = null;
    if (this.dir) rmSync(this.dir, { recursive: true, force: true });
    this.dir = null;
  }

  /** 録音を止めて文字起こしする。失敗したら理由つきで例外 */
  async stop(): Promise<string> {
    const proc = this.proc;
    const dir = this.dir;
    if (!proc || !dir) throw new Error("録音していません");
    this.proc = null;
    try {
      await new Promise<void>((resolve) => {
        proc.on("close", () => resolve());
        proc.stdin?.write("q");
        proc.stdin?.end();
        setTimeout(() => proc.kill("SIGINT"), 1500);
      });
      const wav = join(dir, "in.wav");
      if (!existsSync(wav) || statSync(wav).size < 4000) {
        throw new Error(`録音できませんでした（マイクの許可が拒否されているか、デバイス ${process.env.LPL_MIC ?? ":default"} が使えません）。${this.stderr.trim().slice(-200)}`);
      }
      const r = await run(process.env.LPL_WHISPER_BIN ?? "whisper", [
        wav, "--model", process.env.LPL_WHISPER_MODEL ?? "small", "--language", "ja",
        "--output_format", "txt", "--output_dir", dir, "--fp16", "False", "--verbose", "False",
        "--initial_prompt", INITIAL_PROMPT,
      ], { timeoutMs: 120_000 });
      const txt = join(dir, "in.txt");
      if (r.code !== 0 || !existsSync(txt)) throw new Error(`文字起こしに失敗しました: ${r.stderr.slice(-300)}`);
      const text = normalizeTranscript(readFileSync(txt, "utf8"));
      if (!text) throw new Error("声を聞き取れませんでした");
      return text;
    } finally {
      rmSync(dir, { recursive: true, force: true });
      this.dir = null;
    }
  }
}

let speaking: ChildProcess | null = null;

/** 読み上げる。読み終えたら onDone（途中で止めたときは呼ばない） */
export function speak(text: string, onDone?: () => void): void {
  speaking?.kill();
  const proc = spawn("say", ["-v", process.env.LPL_SAY_VOICE ?? "Kyoko", text], { stdio: "ignore" });
  speaking = proc;
  proc.on("close", (code, signal) => {
    if (speaking === proc) speaking = null;
    if (code === 0 && !signal) onDone?.();
  });
}

export function stopSpeaking(): void {
  speaking?.kill();
  speaking = null;
}

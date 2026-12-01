/**
 * 押して話す音声入力と、任意の読み上げ（Node・macOS 専用）。
 * 録音は ffmpeg（avfoundation）、文字起こしは手元の whisper（openai-whisper）。音声は外部に送らない。
 * 録音ファイルと文字起こしは一時フォルダに置き、終わったら消す。
 * Web 版ではブラウザの録音（MediaRecorder）とサーバー側の文字起こしに置き換える。
 */
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { run } from "./lean.ts";
import { commandExists } from "./tutorProviders.ts";

export interface VoiceSupport {
  input: boolean;
  inputReason: string;
  output: boolean;
}

export function detectVoice(): VoiceSupport {
  const ffmpeg = commandExists("ffmpeg");
  const whisper = commandExists(process.env.LPL_WHISPER_BIN ?? "whisper");
  const input = process.platform === "darwin" && ffmpeg && whisper;
  const missing = [!ffmpeg && "ffmpeg", !whisper && "whisper（openai-whisper）"].filter(Boolean).join("・");
  return {
    input,
    inputReason: input
      ? `録音 ffmpeg・文字起こし whisper ${process.env.LPL_WHISPER_MODEL ?? "small"}（手元で処理し、音声は外部に送らない）`
      : process.platform !== "darwin"
        ? "音声入力は macOS のみ対応（未設定）"
        : `音声入力は未設定（${missing} が見つからない）`,
    output: process.platform === "darwin" && commandExists("say"),
  };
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
      const text = readFileSync(txt, "utf8").trim();
      if (!text) throw new Error("声を聞き取れませんでした");
      return text;
    } finally {
      rmSync(dir, { recursive: true, force: true });
      this.dir = null;
    }
  }
}

let speaking: ChildProcess | null = null;

export function speak(text: string): void {
  speaking?.kill();
  speaking = spawn("say", ["-v", process.env.LPL_SAY_VOICE ?? "Kyoko", text], { stdio: "ignore" });
}

export function stopSpeaking(): void {
  speaking?.kill();
  speaking = null;
}

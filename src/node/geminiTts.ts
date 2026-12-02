/**
 * Gemini TTS で読み上げる（Node・macOS 専用。再生は afplay）。数学アプリ（obsidian の教材の読み上げ）と同じ
 * モデル・声・話し方を既定にする。
 *
 * 鍵の扱い（このリポジトリは公開されている）
 * - API キーは環境変数 GEMINI_API_KEY からだけ読む。1Password から `op run` で起動時に渡す（npm run start:gemini）。
 *   ファイル・コマンドの引数・ログには書かない。
 * - Gemini にはヘッダー x-goog-api-key で渡す（URL のクエリには載せない）。
 * - エラーの文に鍵が混じらないよう、鍵の文字列を伏せてから画面に出す。
 *
 * 送るもの：読み上げる文だけ（チューターの返答・解説の段の文）。音声は一時ファイルにして再生し、すぐ消す。
 */
import { tr } from "../core/i18n.ts";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const GEMINI_TTS_MODEL = process.env.LPL_GEMINI_TTS_MODEL ?? "gemini-3.8-flash-tts";
export const GEMINI_TTS_VOICE = process.env.LPL_GEMINI_VOICE ?? "Charon";
export const GEMINI_TTS_STYLE =
  process.env.LPL_GEMINI_STYLE ?? "大学の数学の家庭教師。落ち着いて、はっきりと、聞き取りやすい速さで説明する";
const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";

export interface Speaker {
  readonly label: string;
  /** 外部に送るか（送るなら画面に送り先を出す） */
  readonly destination: string | null;
  speak(text: string, onDone?: () => void): void;
  /** 次に読む文を先に作っておく（待ち時間を減らす） */
  prefetch?(text: string): void;
  stop(): void;
}

/** 文から鍵を伏せる（エラーの文に混じっても画面・ログに出さない） */
export function redact(text: string, key: string | undefined): string {
  let s = text;
  if (key && key.length >= 8) s = s.split(key).join("[鍵を伏せた]");
  return s.replace(/AIza[0-9A-Za-z_-]{20,}/g, "[鍵を伏せた]");
}

export interface GeminiTtsDeps {
  apiKey: () => string | undefined;
  fetch?: typeof fetch;
  /** WAV を再生し、終わったら（止めたら）resolve する子プロセスを返す */
  play?: (wavPath: string) => ChildProcess;
  onError?: (message: string) => void;
}

/** Gemini に読み上げの音声（WAV）を作ってもらう */
export async function synthesize(text: string, deps: GeminiTtsDeps, signal?: AbortSignal): Promise<Buffer> {
  const key = (deps.apiKey() ?? "").trim();
  if (!key) throw new Error("GEMINI_API_KEY がありません（npm run start:gemini で 1Password から渡してください）");
  const body = {
    contents: [{ role: "user", parts: [{ text, speech_metadata: { style: GEMINI_TTS_STYLE } }] }],
    generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { voice: GEMINI_TTS_VOICE } } },
  };
  const f = deps.fetch ?? fetch;
  let res: Response;
  try {
    res = await f(`${ENDPOINT}/${encodeURIComponent(GEMINI_TTS_MODEL)}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify(body),
      signal,
    });
  } catch (e) {
    throw new Error(redact(`Gemini につながりません: ${(e as Error).message}`, key));
  }
  if (!res.ok) {
    const detail = (await res.text().catch(() => "")).slice(0, 300);
    const why = /API_KEY_INVALID|API key not valid|expired/i.test(detail) ? "鍵が正しくありません" : res.status === 429 ? "回数の上限に達しました" : `HTTP ${res.status}`;
    throw new Error(redact(`Gemini の読み上げに失敗しました（${why}）`, key));
  }
  const json = (await res.json()) as { candidates?: { content?: { parts?: { inlineData?: { data?: string } }[] } }[] };
  const data = json.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData?.data;
  if (!data) throw new Error("Gemini から音声が返ってきませんでした");
  return Buffer.from(data, "base64");
}

/** 読み上げる文を短くする（長すぎると待ち時間が延びる。画面の数式が正なので、記号の羅列は読まない） */
export function trimForSpeech(text: string, max = 400): string {
  const s = text.replace(/\s+/g, " ").trim();
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  const end = Math.max(cut.lastIndexOf("。"), cut.lastIndexOf("."));
  return end > max * 0.5 ? cut.slice(0, end + 1) : cut;
}

export function createGeminiSpeaker(deps: GeminiTtsDeps): Speaker {
  const cache = new Map<string, Promise<Buffer>>();
  let current: { proc: ChildProcess | null; abort: AbortController; dir: string | null } | null = null;
  let seq = 0;
  const play = deps.play ?? ((p: string) => spawn("afplay", [p], { stdio: "ignore" }));

  const get = (text: string) => {
    let p = cache.get(text);
    if (!p) {
      p = synthesize(text, deps);
      cache.set(text, p);
      p.catch(() => cache.delete(text));
      // 覚えておくのは最近のものだけ（会話の中身を溜めない）
      if (cache.size > 8) cache.delete(cache.keys().next().value!);
    }
    return p;
  };

  const stop = () => {
    seq++;
    if (!current) return;
    current.abort.abort();
    current.proc?.kill();
    if (current.dir) rmSync(current.dir, { recursive: true, force: true });
    current = null;
  };

  return {
    label: `Gemini（${GEMINI_TTS_MODEL}・${GEMINI_TTS_VOICE}）`,
    destination: tr("読み上げる文を Google（Gemini API）に送る", "Sends the text being read to Google (Gemini API)"),
    prefetch(text) {
      void get(trimForSpeech(text)).catch(() => {});
    },
    speak(text, onDone) {
      stop();
      const my = ++seq;
      const abort = new AbortController();
      current = { proc: null, abort, dir: null };
      get(trimForSpeech(text))
        .then((wav) => {
          if (my !== seq) return;
          const dir = mkdtempSync(join(tmpdir(), "lpl-tts-"));
          const file = join(dir, "say.wav");
          writeFileSync(file, wav);
          const proc = play(file);
          current = { proc, abort, dir };
          proc.on("close", (code, signal) => {
            rmSync(dir, { recursive: true, force: true });
            if (my !== seq) return;
            current = null;
            if (code === 0 && !signal) onDone?.();
          });
        })
        .catch((e: Error) => {
          if (my === seq) deps.onError?.(redact(e.message, deps.apiKey()));
        });
    },
    stop,
  };
}

/**
 * TUI の入口：plens [<教材 ID か番号>]（bin/plens.mjs）／ npm start [-- <教材 ID か番号>]
 * 環境変数
 *   LPL_TUTOR          claude | codex | fixed（既定：claude があれば claude、なければ codex、どちらもなければ fixed）
 *   LPL_CLAUDE_MODEL   claude -p に渡す --model（既定は claude の設定どおり）
 *   LPL_CODEX_MODEL    codex exec に渡す -m
 *   LPL_MIC_NAME       端末内音声認識で使うマイクの名前の一部（例 EMEET。既定はシステムの既定の入力）
 *   LPL_MIC            録音デバイス（ffmpeg avfoundation の指定。既定 ":default"）
 *   LPL_WHISPER_MODEL  文字起こしのモデル（既定 small）
 *   GEMINI_API_KEY     あれば読み上げを Gemini TTS にする。npm run start:gemini（--secrets .env.op）なら 1Password から op read で読む。
 *                      値はメモリにだけ置き、環境変数から消す（子プロセスに渡さない）
 *   LPL_TTS            say にすると Gemini があっても macOS の say で読む
 *   LPL_LEAN_SERVER    0 で常駐の Lean を起動しない（自分で書く練習の検査が使えなくなる）
 *   LPL_MATH_IMAGES    1 で数式を必ず tmath の画像に、0 で文字に（既定：対応端末なら画像）
 *   LPL_LANG           en で英語版の教材（lesson.en.json）を読む。--lang en でも同じ
 */
import { render } from "ink";
import { parsePrint, type NameInfo } from "../core/lens.ts";
import { collectLessonMath } from "../core/mathImage.ts";
import { createFixedHintProvider, type TutorProvider } from "../core/tutor.ts";
import type { Lesson } from "../core/types.ts";
import { verifyGeneratedLean } from "../node/generatedRunner.ts";
import { LeanServer } from "../node/leanServer.ts";
import { createProgressStore } from "../node/progress.ts";
import { createChatLog } from "../node/chatLog.ts";
import { MOUSE_OFF, MOUSE_ON } from "../core/mouse.ts";
import { loadCurricula, loadGeneratedLessons, makeLesson } from "../node/lessonMaker.ts";
import { CONTENT_DIR, PRIVATE_COURSES_DIR } from "../node/paths.ts";
import { setLang, tr } from "../core/i18n.ts";
import { loadLessons } from "../node/lessons.ts";
import { detectMathImages } from "../node/mathImages.ts";
import { commandExists, createClaudeProvider, createCodexProvider } from "../node/tutorProviders.ts";
import { createGeminiSpeaker } from "../node/geminiTts.ts";
import { getSecret, loadOpRefs, takeFromEnv } from "../node/secrets.ts";
import { ensureDuplexBinary, openLiveSession } from "../node/geminiLive.ts";
import { detectVoice, ensureListenBinary, LiveListener, PushToTalk, speak, stopSpeaking } from "../node/voice.ts";
import { App } from "./App.tsx";
import { setFigureRenderer, setMathImager } from "./math.ts";
import { createFigureRenderer } from "../node/figureImages.ts";

// --lang en は LPL_LANG=en と同じ（教材を読む前に決める）
const langArg = process.argv.indexOf("--lang");
if (langArg >= 0 && process.argv[langArg + 1]) process.env.LPL_LANG = process.argv[langArg + 1];
// 画面の案内も、教材と同じ言語にする
setLang(process.env.LPL_LANG);

const loaded = loadLessons();
const saved = loadGeneratedLessons();
const lessons = [...loaded.lessons, ...saved.lessons];
const errors = [...loaded.errors, ...saved.errors];
if (lessons.length === 0) {
  console.error(tr(`教材を読み込めませんでした。\n${errors.join("\n")}\nまず npm run lean:extract を実行してください。`, `Could not load any lessons.\n${errors.join("\n")}\nRun npm run lean:extract first.`));
  process.exit(1);
}

let all: Lesson[] = lessons;
const getLesson = (id: string) => all.find((l) => l.content.id === id) ?? generatedLookup(id);
// AI の例は App 側で増えるので、id で引けるよう登録口を用意する
const generated = new Map<string, Lesson>();
function generatedLookup(id: string) {
  return generated.get(id);
}

const providers: TutorProvider[] = [];
const notes: string[] = [];
if (commandExists(process.env.LPL_CLAUDE_BIN ?? "claude")) providers.push(createClaudeProvider(getLesson));
else notes.push(tr("claude が見つからないため Claude のチューターは使えません。", "claude was not found, so the Claude tutor is unavailable."));
if (commandExists(process.env.LPL_CODEX_BIN ?? "codex")) providers.push(createCodexProvider(getLesson));
else notes.push(tr("codex が見つからないため Codex のチューターは使えません。", "codex was not found, so the Codex tutor is unavailable."));
providers.push(createFixedHintProvider(getLesson));

const wanted = process.env.LPL_TUTOR;
const initialProviderId = providers.find((p) => p.id === wanted)?.id ?? providers[0]!.id;
if (wanted && wanted !== initialProviderId) notes.push(tr(`LPL_TUTOR=${wanted} は使えないため ${initialProviderId} にしました。`, `LPL_TUTOR=${wanted} is unavailable, so using ${initialProviderId}.`));

// 数式の画像（terminal-math）。全教材の数式を先にまとめて組版し、端末に送っておく
const math = detectMathImages();
setMathImager(math.imager);
// 図は、数式の画像が使えるときだけ（同じ Kitty の画像の道で出す）
if (math.imager) setFigureRenderer(createFigureRenderer());
math.imager?.prepare(lessons.flatMap((l) => collectLessonMath(l.content)));

// 端末内音声認識の補助コマンドが無ければ、初回だけビルドする（swiftc があるとき）
const listenBuild = await ensureListenBinary();
if (listenBuild.message) notes.push(listenBuild.message);
const chatLog = createChatLog();
const voiceSupport = detectVoice();

// 秘密：--secrets <ファイル> があれば op read で読む。環境変数にあればメモリへ移して環境変数から消す
takeFromEnv(["GEMINI_API_KEY"]);
const secretsArg = process.argv.indexOf("--secrets");
if (secretsArg >= 0) notes.push(...loadOpRefs(process.argv[secretsArg + 1] ?? ".env.op", ["GEMINI_API_KEY"]));

// 声のチューター：GEMINI_API_KEY があり、音の出入り口（lpl-duplex。エコーキャンセル付き）を使えれば、Ctrl+R で Gemini Live と会話する
const liveReady = getSecret("GEMINI_API_KEY") && process.env.LPL_LIVE !== "0" ? await ensureDuplexBinary() : { ok: false };
if (liveReady.message) notes.push(liveReady.message);
const liveService = liveReady.ok
  ? {
      label: "Gemini Live",
      open: (h: import("../core/liveTutor.ts").LiveHandlers, system: () => string) =>
        openLiveSession({ apiKey: () => getSecret("GEMINI_API_KEY"), system, model: process.env.LPL_LIVE_MODEL, voice: process.env.LPL_LIVE_VOICE }, h),
    }
  : undefined;

// 読み上げ：GEMINI_API_KEY があれば Gemini TTS（数学アプリと同じモデル・声）、なければ macOS の say
const speakListeners = new Set<(msg: string) => void>();
const gemini =
  getSecret("GEMINI_API_KEY") && process.env.LPL_TTS !== "say"
    ? createGeminiSpeaker({ apiKey: () => getSecret("GEMINI_API_KEY"), onError: (m) => speakListeners.forEach((fn) => fn(m)) })
    : null;

// 常駐の Lean（自分で書く練習の検査と、AI の例の検証に使う）。Mathlib の読み込みに時間がかかるので裏で始める
const leanServer = process.env.LPL_LEAN_SERVER === "0" ? null : new LeanServer();
void leanServer?.start();
const ptt = new PushToTalk();
const live = new LiveListener();

const arg = process.argv.slice(2).find((a, i, all) => !a.startsWith("--") && all[i - 1] !== "--secrets" && all[i - 1] !== "--lang");
const byNumber = Number(arg);
const initialLesson = arg
  ? Number.isInteger(byNumber) && byNumber >= 1 && byNumber <= lessons.length
    ? byNumber - 1
    : Math.max(0, lessons.findIndex((l) => l.content.id === arg))
  : Math.max(0, lessons.findIndex((l) => l.content.id === "de-morgan"));

const provider = providers.find((p) => p.id === initialProviderId)!;
const startup = [
  tr(
    "ようこそ。声（Ctrl+R）か文字で、何でも質問してください。答えは左のステージ（数式・Lean・状態の変化）で見せます。",
    "Welcome. Ask anything by voice (Ctrl+R) or by typing. Answers are shown on the stage at left (formulas, Lean, how the state changes).",
  ),
  ...(liveService
    ? [
        tr(
          "声の会話: Gemini Live。Ctrl+R で始めて終える。話しかけるか Esc で答えを止められる。会話中は声と画面の内容（教材・手・Lean の状態）を Google に送る。",
          "Voice chat: Gemini Live. Ctrl+R starts and ends it. Speak or press Esc to interrupt an answer. During a chat, your voice and the screen (lesson, step, Lean state) are sent to Google.",
        ),
      ]
    : []),
  math.reason,
  gemini
    ? tr(`読み上げ: ${gemini.label}。Ctrl+O で ON / OFF。ON の間は${gemini.destination}。`, `Read aloud: ${gemini.label}. Ctrl+O turns it on or off. While on: ${gemini.destination}.`)
    : voiceSupport.output
      ? tr("読み上げ: macOS の say（手元で処理）。Gemini の声にするには plens --gemini。", "Read aloud: macOS say (runs locally). For the Gemini voice, run plens --gemini.")
      : tr("読み上げは未設定。", "Read aloud is not set up."),
  tr(
    `チューター: ${provider.label}。${provider.external ? `送信先: ${provider.destination}。` : ""}会話は手元に保存します（${chatLog.dir}）。音声は保存しません。`,
    `Tutor: ${provider.label}. ${provider.external ? `Sent to: ${provider.destination}. ` : ""}Chats are saved locally (${chatLog.dir}). Audio is not saved.`,
  ),
  ...notes,
  ...errors,
];

const progress = createProgressStore();

/** Lean に名前を問い合わせる（#check と #print）。開いている名前空間の違いに備えて、よくある前置きも試す */
async function inspect(name: string): Promise<NameInfo> {
  if (!leanServer) throw new Error(tr("常駐の Lean が無効です", "The Lean server is turned off"));
  for (const n of [name, `Set.${name}`, `Finset.${name}`, `Metric.${name}`, `Function.${name}`]) {
    const raw = await leanServer.check(`import Mathlib\n#check @${n}\n#print ${n}\n`, "Lookup.lean");
    if (raw.messages.some((m) => m.severity === "error")) continue;
    const info = raw.messages.filter((m) => m.severity === "information").sort((a, b) => a.pos.line - b.pos.line);
    if (info.length === 0) continue;
    return parsePrint(n, info[0]!.text.trim(), info[1]?.text.trim() ?? null);
  }
  return { resolved: name, kind: "missing", check: "", print: null };
}

// マウスのクリックとホイールを受け取る（LPL_MOUSE=0 で切る。オンの間は、文字の選択に Option（Shift）を押しながらドラッグ）
const mouse = process.env.LPL_MOUSE !== "0" && process.stdout.isTTY;
if (mouse) {
  process.stdout.write(MOUSE_ON);
  process.on("exit", () => process.stdout.write(MOUSE_OFF));
}

const instance = render(
  <App
    lessons={lessons}
    initialLesson={initialLesson}
    startInLibrary={!arg}
    curricula={[...loadCurricula(`${CONTENT_DIR}/courses`), ...(process.env.LPL_PRIVATE === "0" ? [] : loadCurricula(PRIVATE_COURSES_DIR))]}
    startupMessages={startup}
    services={{
      providers,
      initialProviderId,
      voice: {
        supported: voiceSupport.input,
        description: voiceSupport.input ? tr(`Ctrl+R で話す（${voiceSupport.inputReason}）`, `Ctrl+R to talk (${voiceSupport.inputReason})`) : voiceSupport.inputReason,
        live: voiceSupport.live,
        start: (onUpdate, hints) => (voiceSupport.live ? live.start(onUpdate ?? (() => {}), hints) : ptt.start()),
        stop: () => (voiceSupport.live ? live.stop() : ptt.stop()),
        cancel: () => (voiceSupport.live ? live.cancel() : ptt.cancel()),
      },
      speak: gemini ? (t, done) => gemini.speak(t, done) : voiceSupport.output ? speak : undefined,
      stopSpeaking: () => (gemini ? gemini.stop() : stopSpeaking()),
      prefetchSpeech: gemini ? (t) => gemini.prefetch?.(t) : undefined,
      speakLabel: gemini ? gemini.label : voiceSupport.output ? tr("macOS の say", "macOS say") : undefined,
      onSpeakError: (fn) => {
        speakListeners.add(fn);
        return () => speakListeners.delete(fn);
      },
      progress,
      inspect,
      ...(liveService ? { live: liveService } : {}),
      chatLog: (e) => chatLog.write(e),
      makeLesson: leanServer
        ? (topic, provider, currentLesson, onProgress, plan) =>
            makeLesson(topic, { provider, extract: (code) => leanServer.check(code, "Generated.lean"), currentLesson, onProgress, ...(plan ?? {}) }).then((r) => {
              if (r.ok) generated.set(r.lesson.content.id, r.lesson);
              return r;
            })
        : undefined,
      practice: leanServer
        ? {
            get status() {
              return leanServer.status;
            },
            onStatus: (fn) => leanServer.onStatus(fn),
            check: (code) => leanServer.check(code, "Practice.lean", { replacePending: true }),
            restart: () => leanServer.restart(),
          }
        : undefined,
      verifyGenerated: async (gen, meta) => {
        const useServer = leanServer?.status.state === "ready";
        const res = await verifyGeneratedLean(gen, meta, undefined, useServer ? (code) => leanServer!.check(code, "Generated.lean") : undefined);
        if (res.kind !== "rejected" && res.lesson) {
          generated.set(res.lesson.content.id, res.lesson);
          all = [...all, res.lesson];
        }
        return res;
      },
    }}
  />,
);

await instance.waitUntilExit();
if (mouse) process.stdout.write(MOUSE_OFF);
ptt.cancel();
live.cancel();
leanServer?.stop();
gemini?.stop();
stopSpeaking();

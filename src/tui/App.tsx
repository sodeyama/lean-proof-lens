import { Box, Text, useApp, useInput, useStdout } from "ink";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { parseInput, type Parsed } from "../core/commands.ts";
import { tr } from "../core/i18n.ts";
import { speechHints, speechText } from "../core/speech.ts";
import { initialState, reduce, type Action, type ViewState } from "../core/state.ts";
import { backspace, editorFrom, editorText, flushAbbrev, insertText, move, newline, type EditorState } from "../core/editor.ts";
import { buildAttempt, practiceSource, practiceTemplate, readPractice, type PracticeTemplate } from "../core/practice.ts";
import type { RawExtraction } from "../core/proofData.ts";
import { buildTutorRequest, fixedHintReply, fixedReviewReply, type TutorAttempt, type TutorMode, type TutorProvider } from "../core/tutor.ts";
import type { Lesson } from "../core/types.ts";
import type { VerifyResult } from "../node/generatedRunner.ts";
import { clipLine, lineAction, Lines, type Line, type Seg } from "./lines.tsx";
import { parseMouse, type MouseEvent } from "../core/mouse.ts";
import { C, helpLines, inline, tourLines, tutorLines } from "./panes.ts";
import { initialClosed, isGroupKey, libraryItems, libraryLines, type LessonProgressView } from "./library.ts";
import type { Curriculum } from "../core/curriculum.ts";
import { activate, closeInnermost, focusLabel, leanNameOfDefinition, lensItems, overviewRow, overviewStep, sameCursor, visibleRows, type Cursor, type LensContext, type LensMove, type NameInfo, type OpenLevel } from "../core/lens.ts";
import { lensLines } from "./lensPane.ts";
import { DEFINITIONS } from "../core/definitions.ts";
import { tourReply } from "../core/state.ts";
import { formulaRows, pageFirstStep, pageFormula, pageOf } from "../core/lesson.ts";
import { liveSystemText, runLiveTool, type LiveEnv, type LiveHandlers, type LiveSession, type LiveStatus } from "../core/liveTutor.ts";
import { practiceLines, type LeanStatusView, type PracticeView } from "./practicePane.ts";

/** ホイール 1 目盛りで動かす行の数（教材ページ・候補の無いレンズの焦点） */
const WHEEL_ROWS = 3;

export interface VoiceService {
  supported: boolean;
  description: string;
  /** 話している途中の文字が onUpdate で届く（端末内音声認識のとき） */
  live?: boolean;
  start(onUpdate?: (u: { text: string; level?: number; ready?: boolean; ended?: string; device?: string }) => void, hints?: string[]): void;
  stop(): Promise<string>;
  cancel(): void;
}

export interface Services {
  providers: TutorProvider[];
  initialProviderId?: string;
  voice?: VoiceService;
  speak?: (text: string, onDone?: () => void) => void;
  stopSpeaking?: () => void;
  /** 次に読む文を先に作っておく（Gemini のとき） */
  prefetchSpeech?: (text: string) => void;
  /** 読み上げの名前（表示用） */
  speakLabel?: string;
  /** 読み上げの失敗を受け取る */
  onSpeakError?: (fn: (message: string) => void) => () => void;
  verifyGenerated?: (gen: NonNullable<import("../core/tutor.ts").TutorReply["lean"]>, meta: { title: string; question: string }) => Promise<VerifyResult>;
  newRequestId?: () => string;
  /** チャットから教材を作る（AI が案を作り、Lean で検証し、手元に保存する） */
  makeLesson?: (
    topic: string,
    provider: TutorProvider,
    currentLesson: string,
    onProgress: (p: { stage: "drafting" | "checking" | "repairing" | "saving"; attempt: number }) => void,
    plan?: { planId: string; course: string },
  ) => Promise<{ ok: true; lesson: Lesson; attempts: number } | { ok: false; reason: string; attempts: number }>;
  /** 声のチューター（Gemini Live）。あれば Ctrl+R でリアルタイムの会話を始める・終える */
  live?: { label: string; open(h: LiveHandlers, system: () => string): LiveSession };
  /** Lean に名前を問い合わせる（#check と #print。レンズで定義・補題に寄ったとき） */
  inspect?: (name: string) => Promise<NameInfo>;
  /** 会話を手元のファイルに残す */
  chatLog?: (entry: { role: string; text: string; lessonId: string | null; stepId: string | null; source?: string; reply?: unknown }) => void;
  /** 学習の記録（手元のファイル） */
  progress?: {
    all(): Record<string, LessonProgressView | undefined>;
    visit(lessonId: string, stepId: string): void;
    answeredCheck(lessonId: string): void;
  };
  /** 自分で書いた Lean の検査（常駐の Lean） */
  practice?: {
    status: LeanStatusView;
    onStatus(fn: (s: LeanStatusView) => void): () => void;
    check(code: string): Promise<RawExtraction>;
    restart(): void;
  };
}

export interface AppProps {
  lessons: Lesson[];
  services: Services;
  initialLesson?: number;
  /** テスト用に画面の大きさを固定する */
  size?: { columns: number; rows: number };
  startupMessages?: string[];
  /** 教材ページから始める（教材を指定して起動したときは学習画面から） */
  startInLibrary?: boolean;
  /** 本の章・節に沿ったカリキュラム */
  curricula?: Curriculum[];
}

type Focus = "input" | "edit";
type View = "learn" | "library";

let reqCounter = 0;

/** 入力の大きさを 5 段の棒にする */
function levelBar(db: number | undefined): string {
  if (db === undefined) return "▁▁▁▁▁";
  const n = Math.max(0, Math.min(5, Math.round((db + 60) / 8)));
  return "▇".repeat(n) + "▁".repeat(5 - n);
}

export function App({ lessons: baseLessons, services, initialLesson = 0, size, startupMessages = [], startInLibrary = false, curricula = [] }: AppProps) {
  const { exit } = useApp();
  const { stdout } = useStdout();
  const [lessons, setLessons] = useState<Lesson[]>(baseLessons);
  const lessonsRef = useRef(lessons);
  lessonsRef.current = lessons;
  const [state, dispatch] = useReducer(
    (s: ViewState, a: Action) => reduce(s, a, lessonsRef.current),
    undefined,
    () => {
      let s = initialState(initialLesson);
      for (const m of startupMessages) s = reduce(s, { type: "system", text: m }, baseLessons);
      return s;
    },
  );
  const stateRef = useRef(state);
  stateRef.current = state;
  const [focus, setFocus] = useState<Focus>("input");
  const [view, setView] = useState<View>(startInLibrary ? "library" : "learn");
  const [libKey, setLibKey] = useState(() => {
    // 教材ページで最初に選ぶ行：指定の教材（カリキュラムにだけある教材なら、その行）
    const id = baseLessons[initialLesson]?.content.id ?? "";
    const { keys } = libraryItems(baseLessons, curricula);
    // カリキュラム（一番上）にある教材は、そちらの行を選ぶ
    return keys.find((k) => k === `c:lesson:${id}`) ?? keys.find((k) => k === `lesson:${id}`) ?? keys[0] ?? "";
  });
  // 教材ページの開閉：閉じている見出し（分野・コース）。最初は、選んでいる教材を含む見出しだけを開く
  const [libClosed, setLibClosed] = useState<ReadonlySet<string>>(() => initialClosed(baseLessons, curricula, libKey));
  const libClosedRef = useRef(libClosed);
  libClosedRef.current = libClosed;
  useEffect(() => {
    const anc = libraryItems(lessonsRef.current, curricula).parents.get(libKey) ?? [];
    if (anc.some((a) => libClosed.has(a))) setLibClosed((c) => new Set([...c].filter((x) => !anc.includes(x))));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [libKey]);
  const toggleGroup = (k: string, open?: boolean) =>
    setLibClosed((c) => {
      const next = new Set(c);
      if (open ?? next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
  const [progressTick, setProgressTick] = useState(0);
  const [making, setMaking] = useState<string | null>(null);
  // レンズ：全容の行の下に開いている鎖（1 本だけ）と、選んでいる行。教材ページの 📖 から開くときは、開いた後の形を pendingLens に置く
  const [chain, setChain] = useState<OpenLevel[]>([]);
  const [cursor, setCursor] = useState<Cursor>([0]);
  const pendingLens = useRef<{ chain: OpenLevel[]; cursor: Cursor } | null>(null);
  /** 自分で手を移した（↑↓・開く）ときは、手の移動に合わせてレンズを動かさない */
  const lensMovedStep = useRef(false);
  /** レンズから別の教材へ移ったときの、戻り先（Esc で戻る） */
  const [lensReturn, setLensReturn] = useState<{ lessonIndex: number; stepIndex: number; chain: OpenLevel[]; cursor: Cursor; title: string }[]>([]);
  const [infos, setInfos] = useState<Record<string, NameInfo | undefined>>({});
  const infosRef = useRef(infos);
  infosRef.current = infos;
  const setTab = (_: string) => setView("learn");
  const [input, setInput] = useState("");
  /** vim の挿入モード：i・a・/ で入る。入力欄が空でなければ、それも入力中とみなす。Esc・送信で通常モードへ */
  const [typing, setTyping] = useState(false);
  /** vim の gg：直前に g を押したか */
  const gPending = useRef(false);
  const [providerId, setProviderId] = useState(services.initialProviderId ?? services.providers[0]?.id ?? "fixed");
  const [speakOn, setSpeakOn] = useState(false);
  const [recording, setRecording] = useState<"idle" | "recording" | "transcribing">("idle"); // 表示用（判定は recRef）
  const [liveText, setLiveText] = useState("");
  const [level, setLevel] = useState<number | undefined>(undefined);
  const [micReady, setMicReady] = useState(false);
  const [micName, setMicName] = useState("");
  const recStartedAt = useRef(0);
  const lastLiveChange = useRef(0);
  const [showHelp, setShowHelp] = useState(false);
  // 端末の大きさが取れない（0 を返す擬似端末など）ときは既定の大きさ。狭すぎる値は描けないので下限を設ける
  const fit = (c?: number, r?: number) => ({ columns: Math.max(60, c || 120), rows: Math.max(16, r || 40) });
  const [dims, setDims] = useState(fit(size?.columns ?? stdout.columns, size?.rows ?? stdout.rows));
  const hintCount = useRef(0);
  // 自分で書く
  const [practice, setPractice] = useState<PracticeView | null>(null);
  const practiceRef = useRef(practice);
  practiceRef.current = practice;
  const drafts = useRef(new Map<string, EditorState>());
  const [leanStatus, setLeanStatus] = useState<LeanStatusView>(services.practice?.status ?? { state: "failed", message: tr("Lean の検査は未設定", "Lean checking is not set up"), since: Date.now() });
  const [, setClock] = useState(0);
  useEffect(() => services.practice?.onStatus((st) => setLeanStatus({ ...st })), [services.practice]);
  // 準備中は経過秒数を出すため 1 秒ごとに描き直す
  useEffect(() => {
    if (leanStatus.state !== "starting" || !practice) return;
    const t = setInterval(() => setClock((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [leanStatus.state, practice]);

  useEffect(() => {
    if (size) return;
    const onResize = () => setDims(fit(stdout.columns, stdout.rows));
    stdout.on("resize", onResize);
    return () => void stdout.off("resize", onResize);
  }, [stdout, size]);

  const provider = services.providers.find((p) => p.id === providerId) ?? services.providers[0]!;
  const lesson = lessons[state.lessonIndex]!;
  const step = lesson.steps[state.stepIndex]!;

  const system = useCallback((text: string) => dispatch({ type: "system", text }), []);

  // ---- チューターに聞く -------------------------------------------------
  // ---- 声のチューター（Gemini Live） --------------------------------------
  // 終わるときは会話を閉じる（マイクとスピーカーの補助コマンドも止まる）
  useEffect(() => () => liveRef.current?.close(), []);
  const liveRef = useRef<LiveSession | null>(null);
  const [live, setLive] = useState<{ status: Exclude<LiveStatus, "closed">; level?: number } | null>(null);
  /** いまの発言の key（学習者の声・チューターの答え）。一つの発言を一つの行にまとめる */
  const liveKeys = useRef<{ user: string | null; tutor: string | null; n: number }>({ user: null, tutor: null, n: 0 });
  /** レンズで開いている所（道具の read_current が読む） */
  const liveFocus = useRef("");
  useEffect(() => {
    const top = chain.at(-1);
    const l = lessonsRef.current[state.lessonIndex];
    liveFocus.current = top && l ? focusLabel(top.focus, l, state.stepIndex) : "全容";
  }, [chain, cursor, state.lessonIndex, state.stepIndex]);
  const liveEnv = (): LiveEnv => ({ lessons: lessonsRef.current, lessonIndex: stateRef.current.lessonIndex, stepIndex: stateRef.current.stepIndex, focus: liveFocus.current, infos: infosRef.current });
  const liveWhere = () => {
    const l = lessonsRef.current[stateRef.current.lessonIndex]!;
    return { lessonId: l.content.id, stepId: l.steps[stateRef.current.stepIndex]?.stepId ?? "" };
  };
  const liveKey = (role: "user" | "tutor") => {
    const k = liveKeys.current;
    if (!k[role]) k[role] = `live-${role}-${++k.n}-${Date.now()}`;
    return k[role]!;
  };

  /** 道具 go_to：次・前の手、全容、手の id、教材の id */
  const liveGoTo = (target: string): unknown => {
    const t = target.trim();
    const ls = lessonsRef.current;
    const l = ls[stateRef.current.lessonIndex]!;
    if (t === "next" || t === "previous") {
      dispatch({ type: "command", command: { name: t === "next" ? "next_step" : "previous_step" } });
      return { ok: true };
    }
    if (t === "overview") {
      setChain([]);
      return { ok: true };
    }
    const st = l.steps.find((x) => x.stepId === t);
    if (st) {
      dispatch({ type: "command", command: { name: "go_to_step", stepId: st.stepId } });
      return { ok: true };
    }
    const i = ls.findIndex((x) => x.content.id === t);
    if (i >= 0) {
      setView("learn");
      dispatch({ type: "open_lesson", lessonIndex: i });
      return { ok: true, lesson: ls[i]!.content.title };
    }
    return { error: `「${t}」へは動けません。next・previous・overview・手の id・教材の id のどれかを渡してください` };
  };

  const toggleLive = () => {
    if (!services.live) return;
    if (liveRef.current) {
      liveRef.current.close();
      liveRef.current = null;
      setLive(null);
      return;
    }
    services.stopSpeaking?.();
    liveKeys.current = { user: null, tutor: null, n: liveKeys.current.n };
    setLive({ status: "connecting" });
    try {
      liveRef.current = services.live.open(
        {
          onUser: (text, final) => {
            // 学習者が話し始めたら、チューターの次の答えは新しい行に
            liveKeys.current.tutor = null;
            if (text) dispatch({ type: "live_text", key: liveKey("user"), role: "user", text, ...liveWhere() });
            if (final) liveKeys.current.user = null;
          },
          onTutor: (text) => {
            liveKeys.current.user = null;
            dispatch({ type: "live_text", key: liveKey("tutor"), role: "tutor", text, ...liveWhere() });
          },
          onTurnEnd: () => {
            liveKeys.current.tutor = null;
          },
          runTool: async (name, args) => {
            if (name === "show_on_screen") {
              liveKeys.current.user = null;
              dispatch({ type: "live_screen", key: liveKey("tutor"), markdown: String(args.markdown ?? ""), ...liveWhere() });
              return { ok: true };
            }
            if (name === "go_to") return liveGoTo(String(args.target ?? ""));
            // 定義集に無い Lean の名前は、常駐の Lean に #check・#print を問い合わせる
            if (name === "read_definition" && services.inspect) {
              const q = String(args.name ?? "").trim();
              if (q && /[A-Za-z]/.test(q) && !infosRef.current[q]) {
                try {
                  const info = await services.inspect(q);
                  infosRef.current = { ...infosRef.current, [q]: info };
                } catch {
                  // 引けなくても定義集で答える
                }
              }
            }
            return runLiveTool(name, args, liveEnv());
          },
          onStatus: (st, detail) => {
            if (st === "closed") {
              liveRef.current = null;
              setLive(null);
              if (detail) system(tr(`声の会話：${detail}`, `Voice chat: ${detail}`));
              return;
            }
            setLive((v) => ({ ...(v ?? {}), status: st }));
          },
          onLevel: (db) => setLive((v) => (v ? { ...v, level: db } : v)),
        },
        () => liveSystemText(liveEnv()),
      );
    } catch (e) {
      liveRef.current = null;
      setLive(null);
      system(tr(`声の会話を始められませんでした：${(e as Error).message}`, `Could not start the voice chat: ${(e as Error).message}`));
    }
  };

  /** 会話中に打った質問は、Live に送る（声で答える） */
  const sendLiveText = (text: string) => {
    liveKeys.current = { ...liveKeys.current, user: null, tutor: null };
    dispatch({ type: "live_text", key: liveKey("user"), role: "user", text, ...liveWhere() });
    liveKeys.current.user = null;
    liveRef.current?.sendText(text);
  };

  /** 答えを待っている AI への質問（Esc で取り消す） */
  const asking = useRef<{ requestId: string; abort: () => void } | null>(null);
  const cancelAsk = (): boolean => {
    const a = asking.current;
    if (!a || stateRef.current.pending?.requestId !== a.requestId) return false;
    asking.current = null;
    a.abort();
    dispatch({ type: "tutor_error", requestId: a.requestId, message: tr("質問を取り消しました。", "Question cancelled.") });
    return true;
  };

  const ask = useCallback(
    (question: string, mode?: TutorMode, attempt?: TutorAttempt) => {
      const s = stateRef.current;
      const l = lessonsRef.current[s.lessonIndex]!;
      const st = l.steps[s.stepIndex]!;
      const requestId = services.newRequestId?.() ?? `r${++reqCounter}-${Date.now()}`;
      const recent = s.chat
        .filter((e) => e.role === "tutor" && e.lessonId === l.content.id && e.requestId)
        .slice(-2)
        .map((e) => ({ q: s.chat.find((u) => u.role === "user" && u.requestId === e.requestId)?.text ?? "", a: e.text }));
      // 確認の質問への答えなら、その問いと一緒に見てもらう
      const chk = !mode && s.check && s.check.lessonId === l.content.id ? s.check : null;
      if (chk) {
        dispatch({ type: "check_clear" });
        services.progress?.answeredCheck(l.content.id);
        setProgressTick((n) => n + 1);
      }
      const req = buildTutorRequest(l, st, question, {
        requestId,
        mode,
        recent,
        attempt: attempt ?? currentAttempt(),
        ...(chk ? { checkAnswer: { question: chk.question, answer: question } } : {}),
      });
      dispatch({ type: "tutor_request", requestId, lessonId: l.content.id, stepId: st.stepId, question });
      const p = provider;
      const ac = new AbortController();
      asking.current = { requestId, abort: () => ac.abort() };
      p.ask(req, ac.signal)
        .then((reply) => {
          if (ac.signal.aborted) return;
          asking.current = null;
          dispatch({ type: "tutor_reply", requestId, lessonId: l.content.id, stepId: st.stepId, reply, source: p.id, isAI: p.isAI });
          if (speakOn && services.speak && !reply.tour && !liveRef.current) services.speak(speechText([reply.answer, reply.hint].filter(Boolean).join(tr("。", ". "))));
          if (reply.lean && services.verifyGenerated) {
            dispatch({ type: "generated_status", requestId, status: { state: "checking" } });
            services
              .verifyGenerated(reply.lean, { title: tr(`AI の例：${st.content.title}`, `AI example: ${st.content.title}`), question })
              .then((res) => {
                if (res.kind === "rejected") {
                  dispatch({ type: "generated_status", requestId, status: { state: "rejected", reason: res.reason } });
                  return;
                }
                if (res.lesson) setLessons((ls) => [...ls, res.lesson!]);
                dispatch({
                  type: "generated_status",
                  requestId,
                  status: res.kind === "verified" ? { state: "verified", lessonId: res.lesson.content.id } : { state: "failed", problems: res.problems },
                });
              })
              .catch((e: Error) => dispatch({ type: "generated_status", requestId, status: { state: "failed", problems: [e.message] } }));
          }
        })
        .catch((e: Error) => {
          if (ac.signal.aborted) return;
          asking.current = null;
          dispatch({ type: "tutor_error", requestId, message: tr(`${p.label} から返答を得られませんでした: ${e.message.slice(0, 300)}　教材・固定ヒント・画面の操作はそのまま使えます（/tutor fixed で切替）。`, `No answer from ${p.label}: ${e.message.slice(0, 300)}  Lessons, fixed hints and navigation still work (switch with /tutor fixed).`) });
          if (p.isAI) {
            // 障害時は固定ヒントで続ける（AI の返答とは表示を分ける）
            const reply = req.attempt ? fixedReviewReply(req.attempt) : fixedHintReply(l, st.stepId, req.mode, hintCount.current++);
            dispatch({ type: "tutor_reply", requestId: `${requestId}-fixed`, lessonId: l.content.id, stepId: st.stepId, reply, source: "fixed", isAI: false });
          }
        });
    },
    [provider, services, speakOn],
  );

  // ---- 自分で書く ---------------------------------------------------------
  /** 書いている途中なら、その内容と Lean の結果をチューターに渡す材料 */
  function currentAttempt(): TutorAttempt | undefined {
    const p = practiceRef.current;
    if (!p?.result) return undefined;
    const l = lessonsRef.current.find((x) => x.content.id === p.template.lessonId);
    return l ? buildAttempt(l, p.template, editorText(p.editor), p.result, p.editor.row) : undefined;
  }

  const runCheck = useCallback(
    (t: PracticeTemplate, body: string) => {
      const svc = services.practice;
      if (!svc) return;
      setPractice((p) => (p && p.template === t ? { ...p, checking: true } : p));
      svc
        .check(practiceSource(t, body))
        .then((raw) => {
          const result = readPractice(t, body, raw);
          setPractice((p) => (p && p.template === t ? (editorText(p.editor) === body ? { ...p, result, checking: false, error: null, fresh: true } : { ...p, checking: false }) : p));
        })
        .catch((e: Error) => {
          if (/新しい内容で検査し直します/.test(e.message)) return;
          setPractice((p) => (p && p.template === t ? { ...p, checking: false, error: e.message.slice(0, 200) } : p));
        });
    },
    [services.practice],
  );

  // 打つのが止まってから 0.6 秒で検査する
  const practiceText = practice ? editorText(practice.editor) : null;
  const practiceTpl = practice?.template;
  useEffect(() => {
    if (practiceText === null || !practiceTpl || leanStatus.state !== "ready") return;
    const timer = setTimeout(() => runCheck(practiceTpl, practiceText), 600);
    return () => clearTimeout(timer);
  }, [practiceText, practiceTpl, leanStatus.state, runCheck]);

  function startPractice() {
    const s = stateRef.current;
    const l = lessonsRef.current[s.lessonIndex]!;
    if (l.generated) {
      system(tr("AI の例では練習できません。教材（[ ] で切替）を開いてから w を押してください。", "You cannot practise on an AI example. Open a lesson ([ ] to switch), then press w."));
      return;
    }
    const part = l.steps[s.stepIndex]!.part;
    const cur = practiceRef.current;
    if (cur && cur.template.lessonId === l.content.id && cur.template.partId === part.id) {
      setFocus("edit");
      setTab("lean");
      return;
    }
    const template = practiceTemplate(l, part);
    const key = `${template.lessonId}/${template.partId}`;
    const editor = drafts.current.get(key) ?? editorFrom(template.initialBody);
    setPractice({ template, editor, result: null, checking: false, error: null, fresh: false });
    setFocus("edit");
    setTab("lean");
    if (!services.practice) system(tr("Lean の検査が使えないため、書くことはできますが判定は出ません。", "Lean checking is unavailable: you can write, but nothing will be checked."));
    else if (leanStatus.state === "starting") system(tr("Lean を準備中です（Mathlib の読み込み）。書き始めてかまいません。準備ができたらすぐ検査します。", "Lean is starting (loading Mathlib). Go ahead and write; checking starts as soon as it is ready."));
    else system(tr(`「${part.title}」を自分で書きます。\\in → ∈ のように \\ と名前で記号を入れられます。Ctrl+T でチューターに見てもらえます。`, `Write "${part.title}" yourself. Type symbols as \\ plus a name, like \\in → ∈. Ctrl+T asks the tutor to look.`));
  }

  function editPractice(fn: (e: EditorState) => EditorState) {
    setPractice((p) => {
      if (!p) return p;
      const editor = fn(p.editor);
      drafts.current.set(`${p.template.lessonId}/${p.template.partId}`, editor);
      return editorText(editor) === editorText(p.editor) ? { ...p, editor } : { ...p, editor, fresh: false, error: null };
    });
  }

  function reviewPractice() {
    const p = practiceRef.current;
    if (!p) {
      system(tr("まだ自分で書いていません。Ctrl+W（または「自分で書く」）で始められます。", "You have not written anything yet. Ctrl+W starts writing."));
      return;
    }
    const attempt = currentAttempt();
    if (!attempt || !p.fresh) {
      system(tr("Lean の検査が終わってから見てもらえます（少し待って、もう一度 Ctrl+T）。", "The tutor can look once Lean has checked it (wait a moment, then Ctrl+T again)."));
      return;
    }
    const n = p.editor.lines.filter((x) => x.trim()).length;
    ask(
      tr(
        `自分で書いた証明を見てください（${n} 行、Lean の判定: ${attempt.status === "solved" ? "受理" : attempt.status === "incomplete" ? "未完成" : attempt.status === "empty" ? "空" : "エラー"}）`,
        `Please look at my proof (${n} lines, Lean says: ${attempt.status === "solved" ? "accepted" : attempt.status === "incomplete" ? "incomplete" : attempt.status === "empty" ? "empty" : "error"})`,
      ),
      "review",
      attempt,
    );
  }

  // ---- チャットから教材を作る ---------------------------------------------
  function makeFromChat(topic: string, plan?: { planId: string; course: string }) {
    if (!services.makeLesson) return system(tr("教材づくりは使えません（Lean の常駐が無効か、AI のチューターがありません）。", "Making lessons is unavailable (the Lean server is off, or there is no AI tutor)."));
    if (making) return dispatch({ type: "notice", text: tr("いま別の教材を作っています。終わるまでお待ちください。", "Another lesson is being made. Please wait until it finishes.") });
    const l = lessonsRef.current[stateRef.current.lessonIndex]!;
    dispatch({ type: "tutor_request", requestId: `make-${Date.now()}`, lessonId: l.content.id, stepId: l.steps[stateRef.current.stepIndex]!.stepId, question: topic });
    const label: Record<string, string> = {
      drafting: tr("教材の案を作っています", "Drafting the lesson"),
      checking: tr("Lean で検証しています", "Checking in Lean"),
      repairing: tr("Lean のエラーを直しています", "Fixing Lean errors"),
      saving: tr("教材ページに追加しています", "Adding it to the library"),
    };
    setMaking(tr("教材の案を作っています（1 回目）", "Drafting the lesson (attempt 1)"));
    services
      .makeLesson(topic, provider, `${l.content.title}：${l.content.parts.map((p) => p.statement.tex).join(" / ")}`, (p) => setMaking(tr(`${label[p.stage]}（${p.attempt} 回目）`, `${label[p.stage]} (attempt ${p.attempt})`)), plan)
      .then((res) => {
        if (!res.ok) {
          system(tr(`教材にできませんでした：${res.reason}　（Lean が受理しないものは教材にしません）`, `Could not make a lesson: ${res.reason}  (only what Lean accepts becomes a lesson)`));
          return;
        }
        setLessons((ls) => [...ls, res.lesson]);
        setLibKey(plan ? `c:lesson:${res.lesson.content.id}` : `lesson:${res.lesson.content.id}`);
        system(
          tr(
            `教材「${res.lesson.content.title}」を作りました（Lean が受理・${res.attempts} 回目、${res.lesson.steps.length} 手）。教材ページ（Tab）の「チャットから作った教材」にあります。説明と数式は AI の提案で未検証です。`,
            `Made the lesson "${res.lesson.content.title}" (accepted by Lean on attempt ${res.attempts}, ${res.lesson.steps.length} steps). It is in the library (Tab) under "Lessons made from chat". The explanations and formulas are AI suggestions and are not verified.`,
          ),
        );
        setView("library");
      })
      .catch((e: Error) => system(tr(`教材づくりに失敗しました：${e.message.slice(0, 200)}`, `Making the lesson failed: ${e.message.slice(0, 200)}`)))
      .finally(() => setMaking(null));
  }

  // ---- 入力の振り分け ----------------------------------------------------
  const handleParsed = useCallback(
    (parsed: Parsed) => {
      switch (parsed.kind) {
        case "command":
          dispatch({ type: "command", command: parsed.command });
          return;
        case "question":
          if (liveRef.current) sendLiveText(parsed.text);
          else ask(parsed.text);
          return;
        case "reject":
          system(parsed.reason);
          return;
        case "clarify":
          dispatch({
            type: "clarify",
            clarification: {
              prompt: parsed.prompt,
              options: parsed.options.map((o) => ({
                label: o.label,
                action: o.parsed.kind === "command" ? { type: "command", command: o.parsed.command } : { type: "system", text: `__ask__${o.parsed.kind === "question" ? o.parsed.text : ""}` },
              })),
            },
          });
          return;
        case "meta":
          switch (parsed.name) {
            case "help": setShowHelp((v) => !v); return;
            case "explain": ask(tr("この一手を説明して", "Explain this step"), "explain"); return;
            case "hint": ask(tr("答えは言わずヒントだけ", "Just a hint, not the answer"), "hint"); return;
            case "speak": toggleSpeak(parsed.arg === "on" ? true : parsed.arg === "off" ? false : undefined); return;
            case "quit": exit(); return;
            case "write": startPractice(); return;
            case "make": makeFromChat(parsed.arg ?? ""); return;
            case "review": reviewPractice(); return;
            case "provider": {
              const id = parsed.arg;
              const p = services.providers.find((x) => x.id === id);
              if (!p) {
                system(tr(`チューター: ${services.providers.map((x) => `${x.id}（${x.label}）`).join(" / ")}。/tutor <id> で切替`, `Tutors: ${services.providers.map((x) => `${x.id} (${x.label})`).join(" / ")}. Switch with /tutor <id>`));
                return;
              }
              setProviderId(p.id);
              system(tr(`チューターを ${p.label} にしました。${p.external ? `送信先: ${p.destination}` : p.destination}`, `Tutor switched to ${p.label}. ${p.external ? `Sent to: ${p.destination}` : p.destination}`));
              return;
            }
            case "lesson": {
              const n = Number(parsed.arg);
              const idx = Number.isInteger(n) && n >= 1 ? n - 1 : lessonsRef.current.findIndex((l) => l.content.id === parsed.arg);
              if (!parsed.arg || idx < 0 || !lessonsRef.current[idx]) {
                system(tr(`教材: ${lessonsRef.current.map((l, i) => `${i + 1}. ${l.content.title}${l.generated ? "（AI の例）" : ""}`).join(" / ")}`, `Lessons: ${lessonsRef.current.map((l, i) => `${i + 1}. ${l.content.title}${l.generated ? " (AI example)" : ""}`).join(" / ")}`));
                return;
              }
              dispatch({ type: "open_lesson", lessonIndex: idx });
              return;
            }
          }
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ask, services, system],
  );

  // 読み上げの失敗（Gemini の鍵・回数の上限など）は短い知らせに出す
  useEffect(() => services.onSpeakError?.((m) => dispatch({ type: "notice", text: tr(`${m}（読み上げは Ctrl+O で OFF にできます）`, `${m} (Ctrl+O turns read aloud off)`) })), [services]);

  // レンズ：手や教材が外から変わったら（Ctrl+N・声・チューターの提案）、選ぶ行をその手に、開いていればその手を開く
  const lensLesson = useRef(state.lessonIndex);
  useEffect(() => {
    const l = lessonsRef.current[state.lessonIndex];
    if (!l) return;
    const pg = pageOf(l, state.stepIndex);
    const lessonChanged = lensLesson.current !== state.lessonIndex;
    lensLesson.current = state.lessonIndex;
    if (pendingLens.current) {
      const p = pendingLens.current;
      pendingLens.current = null;
      lensMovedStep.current = false;
      setChain(p.chain);
      return setCursor(p.cursor);
    }
    if (lessonChanged) {
      setChain([]);
      return setCursor([overviewRow(l, state.stepIndex) ?? 0]);
    }
    if (lensMovedStep.current) {
      lensMovedStep.current = false;
      return;
    }
    const formula = pageFormula(l, state.stepIndex);
    if (formula) {
      // 式のページ：その手を証明に使う部品の行へ（部品が無ければ、選んでいる行はそのまま）
      const row = overviewRow(l, state.stepIndex);
      if (row === null) return;
      setCursor([row]);
      setChain((prev) => (prev.length > 0 ? [{ focus: { kind: "factor", id: formulaRows(formula)[row]!.id }, from: row }] : []));
      return;
    }
    setCursor([pg.inPage]);
    setChain((prev) => (prev.length > 0 ? [{ focus: { kind: "step", index: state.stepIndex }, from: pg.inPage }] : []));
  }, [state.lessonIndex, state.stepIndex]);

  // 開いた名前・定義は、Lean に #check・#print で問い合わせる（結果は覚えておく）
  const asked = useRef(new Set<string>());
  useEffect(() => {
    if (!services.inspect) return;
    for (const { focus: f } of chain) {
      const d = f.kind === "def" ? DEFINITIONS.find((x) => x.key === f.key) : undefined;
      const name = f.kind === "name" ? f.name : d ? leanNameOfDefinition(d) : undefined;
      if (!name || asked.current.has(name)) continue;
      asked.current.add(name);
      services
        .inspect(name)
        .then((r) => setInfos((m) => ({ ...m, [name]: r })))
        .catch((e: Error) => setInfos((m) => ({ ...m, [name]: { resolved: name, kind: "missing", check: tr(`（問い合わせに失敗：${e.message.slice(0, 80)}）`, `(lookup failed: ${e.message.slice(0, 80)})`), print: null } })));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chain]);

  // 会話を手元のファイルに残す（新しく増えた発言だけ）
  const loggedChat = useRef(0);
  useEffect(() => {
    for (const e of state.chat.slice(loggedChat.current)) {
      services.chatLog?.({ role: e.role, text: e.text, lessonId: e.lessonId, stepId: e.stepId, source: e.source, reply: e.reply });
    }
    loggedChat.current = state.chat.length;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.chat.length]);

  // 短い知らせは 3 秒で消す
  useEffect(() => {
    if (!state.notice) return;
    const t = setTimeout(() => dispatch({ type: "notice", text: null }), 3000);
    return () => clearTimeout(t);
  }, [state.notice?.id]);

  // 解説が開いたら（狭い画面では）真ん中のタブを見せる。読み上げ ON なら段ごとに読み、読み終えたら次の段へ
  const tourKey = state.tour ? `${state.tour.requestId}:${state.tour.index}` : null;
  useEffect(() => {
    if (!state.tour) return;
    setTab("lean");
    const e = tourReply(stateRef.current);
    const st = e?.reply?.tour?.steps[state.tour.index];
    if (!st || !speakOn || !services.speak || liveRef.current) return;
    const last = state.tour.index >= (e?.reply?.tour?.steps.length ?? 0) - 1;
    const next = e?.reply?.tour?.steps[state.tour.index + 1];
    if (next) services.prefetchSpeech?.(speechText(`${next.title}${tr("。", ". ")}${next.explain}`));
    services.speak(speechText(`${st.title}${tr("。", ". ")}${st.explain}`), () => {
      if (!last && stateRef.current.tour && `${stateRef.current.tour.requestId}:${stateRef.current.tour.index}` === tourKey) dispatch({ type: "tour_move", delta: 1 });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tourKey, speakOn]);

  // 読み上げ ON のときは、手を移るたびに題名と説明を読む
  const lessonForSpeech = lessons[state.lessonIndex];
  const stepForSpeech = lessonForSpeech?.steps[state.stepIndex];
  useEffect(() => {
    if (!speakOn || !services.speak || !stepForSpeech || liveRef.current) return;
    services.speak(speechText(
        `${pageOf(lessonsRef.current[stateRef.current.lessonIndex]!, stepForSpeech.index).inPage + 1}${tr("。", ". ")}${stepForSpeech.content.title}${tr("。", ". ")}${stepForSpeech.content.text}`,
      ));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [speakOn, stepForSpeech?.stepId, state.lessonIndex]);

  // 読んだ手を記録する（手元のファイル）
  useEffect(() => {
    if (view !== "learn") return;
    const l = lessonsRef.current[state.lessonIndex];
    const st = l?.steps[state.stepIndex];
    if (l && st && !l.generated) {
      services.progress?.visit(l.content.id, st.stepId);
      setProgressTick((n) => n + 1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, state.lessonIndex, state.stepIndex]);

  const openFromLibrary = (i: number) => {
    const l = lessonsRef.current[i];
    if (!l) return;
    setLensReturn([]); // 教材ページから開き直したら、戻り先は忘れる
    dispatch({ type: "open_lesson", lessonIndex: i });
    const last = services.progress?.all()[l.content.id]?.lastStepId;
    if (last) dispatch({ type: "command", command: { name: "go_to_step", stepId: last } });
    setView("learn");
  };

  /** 読み上げの ON / OFF（引数が無ければ切り替え）。OFF にしたら、読んでいる途中の声と、取りに行っている音声も止める */
  const speakOnRef = useRef(speakOn);
  speakOnRef.current = speakOn;
  const toggleSpeak = (to?: boolean) => {
    const next = to ?? !speakOnRef.current;
    if (next && !services.speak) {
      system(tr("読み上げは未設定です（macOS の say が見つからない）。", "Read aloud is not set up (macOS say was not found)."));
      return;
    }
    if (!next) services.stopSpeaking?.();
    speakOnRef.current = next;
    setSpeakOn(next);
    dispatch({ type: "notice", text: next ? tr("読み上げ ON（Ctrl+O か「読み上げを止めて」で OFF）", "Read aloud on (Ctrl+O to turn off)") : tr("読み上げ OFF", "Read aloud off") });
  };

  const submit = (text: string) => {
    setInput("");
    setTyping(false);
    if (!text.trim()) return;
    handleParsed(parseInput(text, lessonsRef.current[stateRef.current.lessonIndex]!, stateRef.current.stepIndex));
  };

  // ---- 音声入力 -------------------------------------------------------
  // 端末にはキーを離したことが届かない。押しっぱなしの Ctrl+R はキーリピートで連続して届くので、
  // 「連続して届いている間は押している」「途切れたら離した」と見なす（押して話す）。
  // 1 回だけ押したときは、黙ると自動で止まる（または、もう一度 Ctrl+R）。
  const recRef = useRef<"idle" | "recording" | "transcribing">("idle");
  const setRec = (r: "idle" | "recording" | "transcribing") => {
    recRef.current = r;
    setRecording(r);
  };
  const lastRKey = useRef(0);
  const holding = useRef(false);
  const voiceNotice = (text: string) => dispatch({ type: "notice", text });

  const startRecording = () => {
    const v = services.voice;
    if (!v || !v.supported) {
      voiceNotice(tr(`${v?.description ?? "音声入力は未設定"}。テキストで同じ操作ができます。`, `${v?.description ?? "Voice input is not set up"}. You can do the same by typing.`));
      return;
    }
    try {
      // 読み上げをマイクが拾わないように止める
      services.stopSpeaking?.();
      setLiveText("");
      setLevel(undefined);
      setMicReady(!v.live);
      recStartedAt.current = Date.now();
      lastLiveChange.current = Date.now();
      holding.current = false;
      const cur = lessonsRef.current[stateRef.current.lessonIndex];
      setRec("recording");
      v.start(
        (u) => {
          setLiveText((prev) => {
            if (prev !== u.text) lastLiveChange.current = Date.now();
            return u.text;
          });
          if (u.level !== undefined) setLevel(u.level);
          if (u.ready) setMicReady(true);
          if (u.device) setMicName(u.device);
          if (u.ended && recRef.current === "recording") {
            setRec("idle");
            setLiveText("");
            setLevel(undefined);
            voiceNotice(tr(`${u.ended}　テキストで続けられます。`, `${u.ended}  You can continue by typing.`));
          }
        },
        speechHints(cur?.content),
      );
    } catch (e) {
      setRec("idle");
      voiceNotice(tr(`録音を始められませんでした: ${(e as Error).message}`, `Could not start recording: ${(e as Error).message}`));
    }
  };

  const stopRecording = () => {
    const v = services.voice;
    if (!v || recRef.current !== "recording") return;
    holding.current = false;
    setRec("transcribing");
    v.stop()
      .then((text) => {
        const parsed = parseInput(text, lessonsRef.current[stateRef.current.lessonIndex]!, stateRef.current.stepIndex);
        // 画面の操作（次の一手・戻る・図など）はすぐ実行する。質問は外部に送るので、確かめてから Enter
        if (parsed.kind === "command" || parsed.kind === "clarify") {
          voiceNotice(tr(`音声: 「${text}」`, `Heard: "${text}"`));
          handleParsed(parsed);
          return;
        }
        setInput((prev) => (prev ? `${prev} ${text}` : text));
        setFocus("input");
        voiceNotice(tr(`音声: 「${text}」　確かめて Enter で送ってください（直してもよい）。`, `Heard: "${text}"  Check it (edit if needed) and press Enter to send.`));
      })
      .catch((e: Error) => voiceNotice(tr(`${e.message}　テキストで続けられます。`, `${e.message}  You can continue by typing.`)))
      .finally(() => {
        setRec("idle");
        setLiveText("");
        setLevel(undefined);
      });
  };

  /** Ctrl+R：押して話す／1 回押して話す の両方 */
  const toggleRecording = () => {
    const now = Date.now();
    const gap = now - lastRKey.current;
    lastRKey.current = now;
    if (recRef.current === "idle") return startRecording();
    if (recRef.current !== "recording") return;
    // 0.7 秒以内の 2 回目、または間隔の短い連続は「押しっぱなし」（キーリピート）
    if (now - recStartedAt.current < 700 || gap < 200) {
      if (now - recStartedAt.current >= 150) holding.current = true;
      return;
    }
    stopRecording();
  };

  // 押しっぱなしのあいだは連続して届く。0.35 秒途切れたら離したと見なして止める
  useEffect(() => {
    if (recording !== "recording") return;
    const t = setInterval(() => {
      if (holding.current && Date.now() - lastRKey.current > 350) stopRecording();
    }, 80);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recording]);

  // 話し終えて 1.5 秒、文字が変わらなければ自動で止める（端末内音声認識のとき）
  useEffect(() => {
    if (recording !== "recording" || !services.voice?.live || !liveText) return;
    const t = setInterval(() => {
      if (!holding.current && Date.now() - lastLiveChange.current > 1500) stopRecording();
    }, 250);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recording, liveText]);

  const chooseClarification = (i: number) => {
    const c = stateRef.current.clarification;
    const o = c?.options[i];
    dispatch({ type: "clarify", clarification: null });
    if (!o) return;
    if (o.action.type === "system" && o.action.text.startsWith("__ask__")) ask(o.action.text.slice(7));
    else dispatch(o.action);
  };

  const openGenerated = () => {
    const ok = [...stateRef.current.chat].reverse().find((e) => e.generated?.state === "verified" || e.generated?.state === "failed");
    const gen = ok?.generated;
    const idx = gen?.state === "verified" ? lessonsRef.current.findIndex((l) => l.content.id === gen.lessonId) : lessonsRef.current.findLastIndex((l) => l.generated);
    if (idx < 0) {
      system(tr("開ける AI の例はまだありません。", "No AI example to open yet."));
      return;
    }
    dispatch({ type: "open_lesson", lessonIndex: idx });
  };

  const applySuggestion = () => {
    const last = [...stateRef.current.chat].reverse().find((e) => e.reply?.suggest);
    const s = last?.reply?.suggest;
    if (!s || last?.lessonId !== lessonsRef.current[stateRef.current.lessonIndex]?.content.id) {
      system(tr("いまの教材への移動の提案はありません。", "No suggested move for this lesson."));
      return;
    }
    dispatch({ type: "command", command: s });
  };

  const cycleProvider = () => {
    const i = services.providers.findIndex((p) => p.id === providerId);
    const p = services.providers[(i + 1) % services.providers.length]!;
    setProviderId(p.id);
    system(tr(`チューターを ${p.label} にしました。${p.external ? `送信先: ${p.destination}` : p.destination}`, `Tutor switched to ${p.label}. ${p.external ? `Sent to: ${p.destination}` : p.destination}`));
  };

  // ---- マウス：クリックした行の動作（行に付けた action）を実行する。ホイールで前後へ
  function activateLibrary(k: string) {
    if (isGroupKey(k)) return toggleGroup(k);
    if (k.startsWith("def:")) {
      // 📖 の定義は、その教材でその定義を使う最初の手を開き、その中の定義も開いた形で出す（Esc で閉じる）
      const [key, at] = k.slice(4).split("@") as [string, string | undefined];
      const i = lessonsRef.current.findIndex((l) => `lesson:${l.content.id}` === (at ?? "").replace(/^c:/, ""));
      const l = lessonsRef.current[i >= 0 ? i : stateRef.current.lessonIndex]!;
      const ctx: LensContext = { lessons: lessonsRef.current, lesson: l, infos };
      let open: { chain: OpenLevel[]; cursor: Cursor; step: number } | null = null;
      for (const st of l.steps) {
        if (pageFormula(l, st.index)) continue; // 式のページの手は、部品の中で開く
        const j = lensItems({ kind: "step", index: st.index }, ctx, st.index).findIndex((x) => x.kind === "focus" && x.focus.kind === "def" && x.focus.key === key);
        if (j < 0) continue;
        const k0 = pageOf(l, st.index).inPage;
        open = { chain: [{ focus: { kind: "step", index: st.index }, from: k0 }, { focus: { kind: "def", key }, from: j }], cursor: [k0, j], step: st.index };
        break;
      }
      if (i >= 0 && i !== stateRef.current.lessonIndex) {
        if (open) pendingLens.current = { chain: open.chain, cursor: open.cursor };
        openFromLibrary(i);
        if (open) dispatch({ type: "command", command: { name: "go_to_step", stepId: l.steps[open.step]!.stepId } });
        return;
      }
      if (open) {
        lensMovedStep.current = open.step !== stateRef.current.stepIndex;
        dispatch({ type: "command", command: { name: "go_to_step", stepId: l.steps[open.step]!.stepId } });
        setChain(open.chain);
        setCursor(open.cursor);
      }
      setView("learn");
      return;
    }
    if (k.startsWith("plan:")) {
      const plan = curricula.flatMap((c) => c.chapters.flatMap((ch) => ch.sections.flatMap((sec) => sec.planned.map((p) => ({ p, c }))))).find((x) => `plan:${x.p.id}` === k);
      if (plan) makeFromChat(plan.p.topic, { planId: plan.p.id, course: plan.c.title });
      return;
    }
    const i = lessonsRef.current.findIndex((l) => `lesson:${l.content.id}` === k.replace(/^c:/, ""));
    if (i >= 0) openFromLibrary(i);
  }

  // 描画・マウス・ページ送りで同じ寸法を使う（下の「配置」と同じ計算）
  const layout = () => {
    const { columns, rows } = dims;
    const bodyH = Math.max(8, rows - 1 - 1); // 上の帯 1 行・下の案内 1 行
    const narrow = columns < 100;
    const wStage = narrow ? columns - 2 : Math.floor(columns * 0.64);
    const stageH = narrow ? bodyH - Math.max(6, Math.floor(bodyH * 0.35)) - 3 : bodyH;
    return { columns, bodyH, narrow, wStage, stageH, libH: bodyH - 3 };
  };

  /** 教材ページ：選ぶ行を delta 個動かす。"page" は画面に見えている行の数だけ（Ctrl+F / Ctrl+B） */
  function moveLibrary(delta: number, unit: "row" | "page" = "row") {
    const { keys } = libraryItems(lessonsRef.current, curricula, libClosedRef.current);
    const pos = Math.max(0, keys.indexOf(libKey));
    let step = delta;
    if (unit === "page") {
      const { columns, libH } = layout();
      const shown = libraryLines(lessonsRef.current, curricula, libKey, services.progress?.all() ?? {}, columns - 2, libH, libClosed).filter((l) => lineAction(l)?.startsWith("lib:")).length;
      step = delta * Math.max(1, shown - 1); // 1 行は前のページと重ねて、どこから続くか分かるようにする
    }
    setLibKey(keys[Math.max(0, Math.min(keys.length - 1, pos + step))]!);
  }

  /** 学習画面：次・前の定理（1 ページ 1 定理）の最初の手へ */
  function turnPage(delta: number) {
    const l = lessonsRef.current[stateRef.current.lessonIndex]!;
    const pg = pageOf(l, stateRef.current.stepIndex);
    const to = pageFirstStep(l, pg.page + delta);
    if (!to) return dispatch({ type: "notice", text:
        pg.pages === 1
          ? tr(`この教材の${pageFormula(l, stateRef.current.stepIndex) ? "式" : "定理"}は 1 つです。`, `This lesson has only one ${pageFormula(l, stateRef.current.stepIndex) ? "formula" : "theorem"}.`)
          : delta > 0
            ? tr("これが最後の定理です。", "This is the last theorem.")
            : tr("これが最初の定理です。", "This is the first theorem.") });
    services.stopSpeaking?.();
    dispatch({ type: "command", command: { name: "go_to_step", stepId: to.stepId } });
  }

  // ---- レンズの操作 ----------------------------------------------------------
  const lensCtx = (): LensContext => ({ lessons: lessonsRef.current, lesson: lessonsRef.current[stateRef.current.lessonIndex]!, infos });
  const lensActive = () => view === "learn" && !state.tour && !practice && !showHelp;

  /** レンズの動き（開く・閉じる・選ぶ）を画面に当てる */
  function applyLens(m: LensMove) {
    if (m.openLesson !== undefined) {
      // 戻れるように、いまの教材・手・開いている形を覚えておく
      setLensReturn((r) => [...r, { lessonIndex: state.lessonIndex, stepIndex: state.stepIndex, chain, cursor, title: lesson.content.title }].slice(-20));
      return dispatch({ type: "open_lesson", lessonIndex: m.openLesson });
    }
    setChain(m.chain);
    setCursor(m.cursor);
    if (m.goStep !== undefined && m.goStep !== state.stepIndex) {
      lensMovedStep.current = true;
      const st = lesson.steps[m.goStep];
      if (st) dispatch({ type: "command", command: { name: "go_to_step", stepId: st.stepId } });
    }
  }

  /** 見えている行を上下に選ぶ。全容の手の行を選んだら、その手をいまの手にする（チューターへの質問もその手について） */
  function lensSelect(delta: number) {
    const rows = visibleRows(lensCtx(), chain, state.stepIndex);
    const pos = Math.max(0, rows.findIndex((r) => sameCursor(r, cursor)));
    lensSelectRow(rows[Math.max(0, Math.min(rows.length - 1, pos + delta))]!);
  }

  function lensSelectRow(to: Cursor) {
    const go = to.length === 1 ? overviewStep(lesson, to[0]!, state.stepIndex) : undefined;
    applyLens({ chain, cursor: to, ...(go !== undefined ? { goStep: go } : {}) });
  }

  /** Enter：選んだ行を開く（開いていれば閉じる） */
  function lensOpen(at?: Cursor) {
    applyLens(activate(lensCtx(), chain, at ?? cursor, state.stepIndex));
  }

  /** レンズから移ってきた教材から、元の教材の元の形へ戻る。戻り先が無ければ false */
  function lensGoBack(): boolean {
    const back = lensReturn.at(-1);
    const l = back ? lessonsRef.current[back.lessonIndex] : undefined;
    if (!back || !l) return false;
    setLensReturn((r) => r.slice(0, -1));
    pendingLens.current = { chain: back.chain, cursor: back.cursor };
    dispatch({ type: "open_lesson", lessonIndex: back.lessonIndex });
    const st = l.steps[back.stepIndex];
    if (st) dispatch({ type: "command", command: { name: "go_to_step", stepId: st.stepId } });
    dispatch({ type: "notice", text: tr(`「${back.title}」に戻りました。`, `Back to "${back.title}".`) });
    return true;
  }

  /** Esc / ←：いちばん内側を閉じる。閉じるものが無ければ false */
  function lensClose(): boolean {
    const m = closeInnermost(chain, cursor);
    if (!m) return false;
    applyLens(m);
    return true;
  }

  /** gg・G：いま選んでいるものの最初・最後へ（教材ページは行、レンズは見えている行、ほかは Lean の行） */
  function goEdge(dir: -1 | 1) {
    if (view === "library") {
      const { keys } = libraryItems(lessonsRef.current, curricula, libClosedRef.current);
      const k = dir < 0 ? keys[0] : keys.at(-1);
      return void (k && setLibKey(k));
    }
    if (lensActive()) {
      const rows = visibleRows(lensCtx(), chain, state.stepIndex);
      const r = dir < 0 ? rows[0] : rows.at(-1);
      return void (r && lensSelectRow(r));
    }
    dispatch({ type: "move_line", delta: dir * 1e9 });
  }

  function handleMouse(m: MouseEvent) {
    if (!m.press) return;
    const { columns, libH, wStage, stageH } = layout();
    const row = m.y - 1 - 1; // 上の帯 1 行を除いた、本体の中の行（0 始まり）
    if (view === "library") {
      if (m.button === "wheelUp") return moveLibrary(-WHEEL_ROWS);
      if (m.button === "wheelDown") return moveLibrary(WHEEL_ROWS);
      if (m.button !== "left" || row < 0) return;
      const a = lineAction(libraryLines(lessons, curricula, libKey, progressMap, columns - 2, libH, libClosed)[row]);
      if (!a?.startsWith("lib:")) return;
      const k = a.slice(4);
      // 選んである行をもう一度クリックすると開く（予定の節なら作る）
      return k === libKey ? activateLibrary(k) : setLibKey(k);
    }
    if (m.button === "wheelUp" || m.button === "wheelDown") {
      const delta = m.button === "wheelUp" ? -1 : 1;
      if (state.tour) return dispatch({ type: "tour_move", delta });
      if (lensActive()) return lensSelect(delta);
      return dispatch({ type: "command", command: { name: delta < 0 ? "previous_step" : "next_step" } });
    }
    if (m.button !== "left" || row < 0) return;
    if (m.x > wStage) return; // 右のチューター欄
    const a = lineAction(stage(wStage, stageH).slice(0, stageH)[row]);
    if (!a) return;
    const [kind, arg] = [a.slice(0, a.indexOf(":")), a.slice(a.indexOf(":") + 1)];
    if (kind === "open") return dispatch({ type: "open_lesson", lessonIndex: Number(arg) });
    if (kind === "step") {
      const st = lesson.steps[Number(arg)];
      if (st) dispatch({ type: "command", command: { name: "go_to_step", stepId: st.stepId } });
    } else if (kind === "lens") {
      // 選んである行をもう一度クリックすると開く（開いていれば閉じる）
      const path = arg.split(".").map(Number);
      if (sameCursor(path, cursor)) lensOpen(path);
      else lensSelectRow(path);
    }
  }

  useInput((ch, key) => {
    const mouse = parseMouse(ch);
    if (mouse) return handleMouse(mouse);
    if (state.clarification) {
      if (key.escape) dispatch({ type: "clarify", clarification: null });
      const n = Number(ch);
      if (n >= 1 && n <= state.clarification.options.length) chooseClarification(n - 1);
      return;
    }
    // どこでも効くキー
    if (key.ctrl && ch === "r") return services.live ? toggleLive() : toggleRecording();
    if (key.ctrl && ch === "o") return toggleSpeak();
    if (key.ctrl && ch === "t") return reviewPractice();

    // 自分で書く：ステージで編集する
    if (focus === "edit" && practice) {
      if (key.escape || key.tab) return setFocus("input");
      if (key.ctrl && ch === "s") return (editPractice(flushAbbrev), runCheck(practice.template, editorText(flushAbbrev(practice.editor))));
      if (key.ctrl && ch === "l") return services.practice?.restart();
      if (key.ctrl && ch === "a") return editPractice((e) => move(e, "home"));
      if (key.ctrl && ch === "e") return editPractice((e) => move(e, "end"));
      if (key.ctrl && ch === "n") return dispatch({ type: "command", command: { name: "next_step" } });
      if (key.ctrl && ch === "p") return dispatch({ type: "command", command: { name: "previous_step" } });
      if (key.upArrow) return editPractice((e) => move(e, "up"));
      if (key.downArrow) return editPractice((e) => move(e, "down"));
      if (key.leftArrow) return editPractice((e) => move(e, "left"));
      if (key.rightArrow) return editPractice((e) => move(e, "right"));
      if (key.return) return editPractice(newline);
      if (key.backspace || key.delete) return editPractice(backspace);
      if (key.ctrl && ch === "i") return editPractice((e) => insertText(flushAbbrev(e), "  "));
      if (key.ctrl || key.meta || key.pageUp || key.pageDown) return;
      if (ch) editPractice((e) => insertText(e, ch));
      return;
    }

    if (key.tab) return setView((v) => (v === "library" ? "learn" : "library"));
    // ページ送り：教材ページは選ぶ行を 1 画面分、学習画面は次・前の定理へ
    if (key.ctrl && (ch === "f" || ch === "b")) {
      const delta = ch === "f" ? 1 : -1;
      if (view === "library") return moveLibrary(delta, "page");
      return turnPage(delta);
    }
    if (key.ctrl && ch === "w") {
      if (view === "library") {
        const i = lessonsRef.current.findIndex((l) => `lesson:${l.content.id}` === libKey.replace(/^c:/, ""));
        if (i >= 0) openFromLibrary(i);
      }
      return startPractice();
    }
    if (key.ctrl && ch === "e") return ask(tr("この一手を説明して", "Explain this step"), "explain");
    if (key.ctrl && ch === "g") return applySuggestion();
    if (key.ctrl && ch === "n") return dispatch({ type: "command", command: { name: "next_step" } });
    if (key.ctrl && ch === "p") return dispatch({ type: "command", command: { name: "previous_step" } });

    const empty = input === "" && recording === "idle";
    // vim の通常モード：入力欄が空で、i・a・/ を押していない。英字のキーは操作になる（矢印・Ctrl はいつでも効く）
    const normal = empty && !typing && !key.ctrl && !key.meta;
    const gWas = gPending.current;
    gPending.current = false;
    if (normal) {
      if (ch === "g") {
        if (gWas) return goEdge(-1);
        gPending.current = true;
        return;
      }
      if (ch === "G") return goEdge(1);
      if (ch === "i" || ch === "a") return setTyping(true);
      if (ch === "/") return (setTyping(true), setInput("/"));
    }
    const vim = normal ? ({ h: "left", j: "down", k: "up", l: "right" } as const)[ch as "h" | "j" | "k" | "l"] : undefined;
    const up = key.upArrow || vim === "up";
    const down = key.downArrow || vim === "down";
    const left = key.leftArrow || vim === "left";
    const right = key.rightArrow || vim === "right";
    // 教材ページ：j/k（↑↓）で選び、l か Enter で開く（文字を打てば質問・教材づくりの頼みになる）
    if (view === "library") {
      const { keys } = libraryItems(lessonsRef.current, curricula, libClosedRef.current);
      const pos = Math.max(0, keys.indexOf(libKey));
      if (up) return setLibKey(keys[Math.max(0, pos - 1)]!);
      if (down) return setLibKey(keys[Math.min(keys.length - 1, pos + 1)]!);
      if (empty && (key.return || vim === "right")) return activateLibrary(libKey);
      // ←（h）：見出しなら閉じる（閉じていれば外側の見出しへ）。教材なら、それを含むコースを閉じて見出しへ
      if (empty && left) {
        const { parents } = libraryItems(lessonsRef.current, curricula);
        const anc = parents.get(libKey) ?? [];
        if (isGroupKey(libKey) && !libClosed.has(libKey)) return toggleGroup(libKey, false);
        const g = anc.at(-1);
        if (!g) return;
        if (!isGroupKey(libKey)) toggleGroup(g, false);
        return setLibKey(g);
      }
    } else if (empty) {
      // 学習画面：入力が空なら h/l（←→）で解説の段か一手、j/k（↑↓）で Lean の行
      if (state.tour) {
        if (right || key.return) return (services.stopSpeaking?.(), dispatch({ type: "tour_move", delta: 1 }));
        if (left) return (services.stopSpeaking?.(), dispatch({ type: "tour_move", delta: -1 }));
      } else if (lensActive()) {
        // レンズ：j/k 選ぶ・l / Enter 開く（開いていれば閉じる）・h 内側から閉じる・Backspace 全部閉じて全容へ
        if (up) return lensSelect(-1);
        if (down) return lensSelect(1);
        if (right || key.return) return lensOpen();
        if (left) return void lensClose();
        if (key.backspace || key.delete) return applyLens({ chain: [], cursor: [cursor[0]!] });
      } else {
        if (right) return dispatch({ type: "command", command: { name: "next_step" } });
        if (left) return dispatch({ type: "command", command: { name: "previous_step" } });
      }
      if (up) return dispatch({ type: "move_line", delta: -1 });
      if (down) return dispatch({ type: "move_line", delta: 1 });
      if (ch === "?" && !typing) return setShowHelp((v) => !v);
    }
    // Esc：入力を消す（入力モードをやめる） → 解説を閉じる → 確認の質問をとばす → 書くのをやめる → ヘルプを閉じる
    if (key.escape) {
      if (liveRef.current && live && (live.status === "speaking" || live.status === "thinking")) return liveRef.current.stop();
      if (input || typing) return (setInput(""), setTyping(false));
      if (cancelAsk()) return;
      if (state.tour) return (services.stopSpeaking?.(), dispatch({ type: "tour_close" }));
      if (lensActive() && lensClose()) return;
      if (lensActive() && lensGoBack()) return;
      if (state.check) return (dispatch({ type: "check_clear" }), dispatch({ type: "notice", text: tr("確認の質問をとばしました。", "Skipped the check question.") }));
      if (practice) return (setPractice(null), dispatch({ type: "notice", text: tr("書くのをやめました（Ctrl+W で書いた内容に戻れます）。", "Stopped writing (Ctrl+W brings back what you wrote).") }));
      if (showHelp) return setShowHelp(false);
      return;
    }
    if (key.return) return submit(input);
    if (key.backspace || key.delete) return setInput((v) => [...v].slice(0, -1).join(""));
    if (key.ctrl && ch === "u") return setInput("");
    if (key.ctrl || key.meta || key.leftArrow || key.rightArrow || key.upArrow || key.downArrow || key.pageUp || key.pageDown) return;
    // 通常モードの英字 1 文字は操作のキー。割り当ての無いものは打ち方を知らせる
    if (normal && /^[\x20-\x7e]$/.test(ch)) return dispatch({ type: "notice", text: tr("英字は操作のキーです。英字で打つときは i（コマンドは /）。日本語はそのまま打てます。", "Letters are keys here. Press i to type (/ for a command).") });
    // IME で確定した文字列や貼り付けはまとめて届く
    if (ch) setInput((v) => v + ch.replace(/[\r\n]+/g, " "));
  });

  // ---- 配置 ---------------------------------------------------------------
  const { columns, rows } = dims;
  const rKey = services.live
    ? live
      ? tr("Ctrl+R 会話を終える · Esc 答えを止める", "Ctrl+R end chat · Esc stop answer")
      : tr("Ctrl+R 声で会話", "Ctrl+R voice chat")
    : tr("Ctrl+R 話す", "Ctrl+R talk");
  const tutorView = {
    provider,
    voiceText: tr(
      `${services.voice?.description ?? "未設定"}${services.speakLabel ? `・読み上げ: ${services.speakLabel}` : ""}`,
      `${services.voice?.description ?? "Not set up"}${services.speakLabel ? ` · Read aloud: ${services.speakLabel}` : ""}`,
    ),
    speakOn,
    recording,
    ...(live ? { live } : {}),
  };

  // 上の帯：教材名・検証・手の進み具合
  const titleBar = (): Line => {
    const r = lesson.proof.report;
    const badge: Seg = lesson.generated
      ? { text: r.verified ? tr(" Lean が受理（AI 作） ", " Accepted by Lean (AI) ") : tr(" Lean 未通過（AI 作） ", " Not accepted by Lean (AI) "), color: "black", bg: r.verified ? "green" : "red" }
      : { text: r.verified ? tr(" Lean 検証済み ", " Verified in Lean ") : tr(" Lean 検証に失敗 ", " Lean check failed "), color: "black", bg: r.verified ? "green" : "red" };
    // 1 ページ 1 定理：点と数は、いまの定理の手だけを数える
    const pg = pageOf(lesson, state.stepIndex);
    const dotsN = Math.min(pg.count, 40);
    const dots: Seg[] = [];
    for (let i = 0; i < dotsN; i++) {
      const idx = Math.floor((i * pg.count) / dotsN);
      dots.push({ text: "●", color: idx < pg.inPage ? "green" : idx === pg.inPage ? C.hl : "gray", bold: idx === pg.inPage });
    }
    // 狭い端末で切れても困らないよう、定理の題名はいちばん後ろに
    const formula = pageFormula(lesson, state.stepIndex);
    const word = formula ? tr("式", "Formula") : tr("定理", "Theorem");
    const pageSeg: Seg[] = pg.pages > 1 ? [{ text: `${word} ${pg.page + 1}/${pg.pages}`, color: C.accent, bold: true }, { text: "  " }] : [];
    const partTitle: Seg[] = [{ text: tr(`   ${word}：`, `   ${word}: `), dim: true }, { text: formula?.title ?? lesson.steps[pg.first]!.part.title, color: C.accent }];
    return clipLine(
      [
        { text: view === "library" ? tr("教材ページ", "Library") : lesson.content.title, bold: true },
        { text: "  " },
        ...(view === "learn" ? [badge, { text: "  " }, ...pageSeg, ...dots, { text: tr(`  一手 ${pg.inPage + 1}/${pg.count}`, `  Step ${pg.inPage + 1}/${pg.count}`), dim: true }, ...partTitle] : []),
        { text: `   ${speakOn ? "🔊 " : ""}${services.speakLabel && speakOn ? services.speakLabel : ""}`, dim: true },
      ],
      columns - 2,
    );
  };
  const narrow = columns < 100;
  const headH = 1;
  const footH = 1;
  const inputH = 3;
  const bodyH = Math.max(8, rows - headH - footH);

  // ステージ：解説の段 ＞ 自分で書く ＞ 一手の場面
  const practiceLesson = practice ? lessons.find((l) => l.content.id === practice.template.lessonId) : undefined;
  const stage = (w: number, h: number): Line[] =>
    showHelp
      ? helpLines(w)
      : (tourLines(lesson, state, w, h, practice ? { lines: practice.editor.lines, label: tr("自分で書いたコード", "Your code") } : undefined) ??
        (practice && practiceLesson
          ? practiceLines(practiceLesson, practice, leanStatus, focus === "edit", w, h)
          : lensLines({ lessons, lesson, infos }, chain, cursor, state, w, h, !!services.inspect, lensReturn.at(-1)?.title)));

  const progressMap = (() => {
    void progressTick;
    return services.progress?.all() ?? {};
  })();

  const inputBox = (w: number) => (
    <Box borderStyle="round" borderColor={focus === "input" ? "cyan" : "gray"} paddingX={1} width={w} height={inputH}>
      {recording !== "idle" ? (
        <Text wrap="truncate">
          <Text color="red" bold>{recording === "recording" ? `● ${levelBar(level)} ` : "… "}</Text>
          {input ? `${input} ` : ""}
          <Text color="yellow">
            {liveText || (recording === "recording" ? (micReady ? tr(`${micName ? `${micName}で` : ""}聞いています…`, `Listening${micName ? ` on ${micName}` : ""}…`) : tr("マイクを準備中…", "Getting the mic ready…")) : tr("文字にしています…", "Transcribing…"))}
          </Text>
        </Text>
      ) : input || (typing && focus === "input") ? (
        <Text wrap="truncate-start">
          {input}
          <Text inverse> </Text>
        </Text>
      ) : (
        <Text dimColor wrap="truncate">
          {focus === "edit"
            ? tr("ステージで書いています（Esc で質問欄へ）", "Writing on the stage (Esc for the question box)")
            : state.check
              ? tr("確認の質問に、声か文字で答える（Esc でとばす）", "Answer the check question by voice or text (Esc to skip)")
              : view === "library"
                ? tr("質問する／「〇〇の教材を作って」…（日本語はそのまま、英字は i のあと。Ctrl+R で話す）", "Ask a question / \"make a lesson on …\" (press i to type, Ctrl+R to talk)")
                : tr("ここ、なぜ？／この一手を説明して…（日本語はそのまま、英字は i のあと。Ctrl+R で話す）", "Why this? / Explain this step… (press i to type, Ctrl+R to talk)")}
        </Text>
      )}
    </Box>
  );

  const footer = making ? (
    <Text color="cyan" wrap="truncate">
      ⏳ {making}…{tr("（数分かかることがあります。その間も読み進められます）", " (this can take a few minutes; keep reading meanwhile)")}
    </Text>
  ) : state.notice ? (
    <Text color="yellow" wrap="truncate">
      {state.notice.text}
    </Text>
  ) : (
    <Text dimColor wrap="truncate">
      {focus === "edit"
        ? tr(
            "Enter 改行 · 矢印 移動 · Ctrl+I 字下げ · Ctrl+T 見てもらう · Ctrl+S 検査 · Ctrl+L Lean 再起動 · Esc 質問欄へ",
            "Enter newline · arrows move · Ctrl+I indent · Ctrl+T ask tutor · Ctrl+S check · Ctrl+L restart Lean · Esc question box",
          )
        : typing || input
          ? tr(`入力中：Enter 送る · Esc 消して操作のキーへ戻る · Ctrl+U 消す · ${rKey}`, `Typing: Enter send · Esc clear and back to keys · Ctrl+U clear · ${rKey}`)
          : view === "library"
          ? tr(
              `j/k 選ぶ · gg/G 最初/最後 · l/Enter 開く · Ctrl+F/B ページ送り · i 打つ · / コマンド · Tab 学習画面 · ${rKey} · Ctrl+C 終了`,
              `j/k select · gg/G first/last · l/Enter open · Ctrl+F/B page · i type · / command · Tab lesson · ${rKey} · Ctrl+C quit`,
            )
          : state.tour
            ? tr("解説中：l / Enter 次の段 · h 前の段 · Esc 閉じる · 質問は日本語ならそのまま、英字は i のあと／話す", "Walkthrough: l/Enter next · h back · Esc close · i to type a question, or talk")
            : practice
              ? tr(`h/l 一手 · Ctrl+W 書く · Ctrl+T 見てもらう · Esc やめる · ${rKey} · Ctrl+O 読み上げ · Tab 教材`, `h/l step · Ctrl+W write · Ctrl+T ask tutor · Esc stop · ${rKey} · Ctrl+O read aloud · Tab library`)
              : tr(
                  `${lensReturn.length > 0 && chain.length === 0 ? `Esc 「${lensReturn.at(-1)!.title}」へ戻る · ` : ""}j/k 選ぶ · l/Enter 開閉 · h/Esc 内側から閉じる · gg/G 最初/最後 · BS 全容 · i 打つ · Ctrl+N/P 一手${pageOf(lesson, state.stepIndex).pages > 1 ? " · Ctrl+F/B 定理" : ""} · Ctrl+E 説明 · Ctrl+W 書く · ${rKey} · Ctrl+O 読み上げ · Tab 教材 · ? 操作`,
                  `${lensReturn.length > 0 && chain.length === 0 ? `Esc back to "${lensReturn.at(-1)!.title}" · ` : ""}j/k select · l/Enter open/close · h/Esc close inner · gg/G first/last · BS overview · i type · Ctrl+N/P step${pageOf(lesson, state.stepIndex).pages > 1 ? " · Ctrl+F/B theorem" : ""} · Ctrl+E explain · Ctrl+W write · ${rKey} · Ctrl+O read aloud · Tab library · ? keys`,
                )}
    </Text>
  );

  let body: React.ReactNode;
  if (view === "library") {
    body = (
      <Box flexDirection="column">
        <Lines lines={libraryLines(lessons, curricula, libKey, progressMap, columns - 2, bodyH - inputH, libClosed)} width={columns - 2} height={bodyH - inputH} />
        {inputBox(columns)}
      </Box>
    );
  } else if (!narrow) {
    const wStage = Math.floor(columns * 0.64);
    const wTalk = columns - wStage - 3;
    body = (
      <Box flexDirection="row" gap={1}>
        <Lines lines={stage(wStage, bodyH)} width={wStage} height={bodyH} />
        <Box flexDirection="column" width={wTalk + 2}>
          <Lines lines={tutorLines(lesson, state, tutorView, wTalk, bodyH - inputH)} width={wTalk} height={bodyH - inputH} />
          {inputBox(wTalk + 2)}
        </Box>
      </Box>
    );
  } else {
    // 狭い画面：ステージの下にチューター（直近だけ）と入力欄
    const talkH = Math.max(6, Math.floor(bodyH * 0.35));
    const stageH = bodyH - talkH - inputH;
    body = (
      <Box flexDirection="column">
        <Lines lines={stage(columns - 2, stageH)} width={columns - 2} height={stageH} />
        <Lines lines={tutorLines(lesson, state, tutorView, columns - 2, talkH)} width={columns - 2} height={talkH} />
        {inputBox(columns)}
      </Box>
    );
  }

  return (
    <Box flexDirection="column" width={columns}>
      <Lines lines={[titleBar()]} width={columns - 2} height={headH} />
      {body}
      {footer}
    </Box>
  );
}

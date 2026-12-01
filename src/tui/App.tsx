import { Box, Text, useApp, useInput, useStdout } from "ink";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { parseInput, type Parsed } from "../core/commands.ts";
import { speechHints, speechText } from "../core/speech.ts";
import { initialState, reduce, type Action, type ViewState } from "../core/state.ts";
import { backspace, editorFrom, editorText, flushAbbrev, insertText, move, newline, type EditorState } from "../core/editor.ts";
import { buildAttempt, practiceSource, practiceTemplate, readPractice, type PracticeTemplate } from "../core/practice.ts";
import type { RawExtraction } from "../core/proofData.ts";
import { buildTutorRequest, fixedHintReply, fixedReviewReply, type TutorAttempt, type TutorMode, type TutorProvider } from "../core/tutor.ts";
import type { Lesson } from "../core/types.ts";
import type { VerifyResult } from "../node/generatedRunner.ts";
import { Lines, type Line } from "./lines.tsx";
import { headerLines, helpLines, leanLines, textbookLines, tourLines, tutorLines } from "./panes.ts";
import { tourReply } from "../core/state.ts";
import { practiceLines, type LeanStatusView, type PracticeView } from "./practicePane.ts";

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
}

type Focus = "input" | "browse" | "edit";
type Tab = "text" | "lean" | "tutor";

let reqCounter = 0;

/** 入力の大きさを 5 段の棒にする */
function levelBar(db: number | undefined): string {
  if (db === undefined) return "▁▁▁▁▁";
  const n = Math.max(0, Math.min(5, Math.round((db + 60) / 8)));
  return "▇".repeat(n) + "▁".repeat(5 - n);
}

export function App({ lessons: baseLessons, services, initialLesson = 0, size, startupMessages = [] }: AppProps) {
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
  const [tab, setTab] = useState<Tab>("text");
  const [input, setInput] = useState("");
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
  const [dims, setDims] = useState({ columns: size?.columns ?? stdout.columns ?? 120, rows: size?.rows ?? stdout.rows ?? 40 });
  const hintCount = useRef(0);
  // 自分で書く
  const [practice, setPractice] = useState<PracticeView | null>(null);
  const practiceRef = useRef(practice);
  practiceRef.current = practice;
  const drafts = useRef(new Map<string, EditorState>());
  const [leanStatus, setLeanStatus] = useState<LeanStatusView>(services.practice?.status ?? { state: "failed", message: "Lean の検査は未設定", since: Date.now() });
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
    const onResize = () => setDims({ columns: stdout.columns, rows: stdout.rows });
    stdout.on("resize", onResize);
    return () => void stdout.off("resize", onResize);
  }, [stdout, size]);

  const provider = services.providers.find((p) => p.id === providerId) ?? services.providers[0]!;
  const lesson = lessons[state.lessonIndex]!;
  const step = lesson.steps[state.stepIndex]!;

  const system = useCallback((text: string) => dispatch({ type: "system", text }), []);

  // ---- チューターに聞く -------------------------------------------------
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
      const req = buildTutorRequest(l, st, question, { requestId, mode, recent, attempt: attempt ?? currentAttempt() });
      dispatch({ type: "tutor_request", requestId, lessonId: l.content.id, stepId: st.stepId, question });
      const p = provider;
      p.ask(req)
        .then((reply) => {
          dispatch({ type: "tutor_reply", requestId, lessonId: l.content.id, stepId: st.stepId, reply, source: p.id, isAI: p.isAI });
          if (speakOn && services.speak && !reply.tour) services.speak(speechText([reply.answer, reply.hint].filter(Boolean).join("。")));
          if (reply.lean && services.verifyGenerated) {
            dispatch({ type: "generated_status", requestId, status: { state: "checking" } });
            services
              .verifyGenerated(reply.lean, { title: `AI の例：${st.content.title}`, question })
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
          dispatch({ type: "tutor_error", requestId, message: `${p.label} から返答を得られませんでした: ${e.message.slice(0, 300)}　教材・固定ヒント・画面の操作はそのまま使えます（/tutor fixed で切替）。` });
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
      system("AI の例では練習できません。教材（[ ] で切替）を開いてから w を押してください。");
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
    if (!services.practice) system("Lean の検査が使えないため、書くことはできますが判定は出ません。");
    else if (leanStatus.state === "starting") system("Lean を準備中です（Mathlib の読み込み）。書き始めてかまいません。準備ができたらすぐ検査します。");
    else system(`「${part.title}」を自分で書きます。\\in → ∈ のように \\ と名前で記号を入れられます。Ctrl+T でチューターに見てもらえます。`);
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
      system("まだ自分で書いていません。閲覧モードで w（または /write）で始められます。");
      return;
    }
    const attempt = currentAttempt();
    if (!attempt || !p.fresh) {
      system("Lean の検査が終わってから見てもらえます（少し待って、もう一度 Ctrl+T）。");
      return;
    }
    const n = p.editor.lines.filter((x) => x.trim()).length;
    ask(`自分で書いた証明を見てください（${n} 行、Lean の判定: ${attempt.status === "solved" ? "受理" : attempt.status === "incomplete" ? "未完成" : attempt.status === "empty" ? "空" : "エラー"}）`, "review", attempt);
  }

  // ---- 入力の振り分け ----------------------------------------------------
  const handleParsed = useCallback(
    (parsed: Parsed) => {
      switch (parsed.kind) {
        case "command":
          dispatch({ type: "command", command: parsed.command });
          return;
        case "question":
          ask(parsed.text);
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
            case "explain": ask("この一手を説明して", "explain"); return;
            case "hint": ask("答えは言わずヒントだけ", "hint"); return;
            case "speak": toggleSpeak(); return;
            case "quit": exit(); return;
            case "write": startPractice(); return;
            case "review": reviewPractice(); return;
            case "provider": {
              const id = parsed.arg;
              const p = services.providers.find((x) => x.id === id);
              if (!p) {
                system(`チューター: ${services.providers.map((x) => `${x.id}（${x.label}）`).join(" / ")}。/tutor <id> で切替`);
                return;
              }
              setProviderId(p.id);
              system(`チューターを ${p.label} にしました。${p.external ? `送信先: ${p.destination}` : p.destination}`);
              return;
            }
            case "lesson": {
              const n = Number(parsed.arg);
              const idx = Number.isInteger(n) && n >= 1 ? n - 1 : lessonsRef.current.findIndex((l) => l.content.id === parsed.arg);
              if (!parsed.arg || idx < 0 || !lessonsRef.current[idx]) {
                system(`教材: ${lessonsRef.current.map((l, i) => `${i + 1}. ${l.content.title}${l.generated ? "（AI の例）" : ""}`).join(" / ")}`);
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
  useEffect(() => services.onSpeakError?.((m) => dispatch({ type: "notice", text: `${m}（読み上げは s で止められます）` })), [services]);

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
    if (!st || !speakOn || !services.speak) return;
    const last = state.tour.index >= (e?.reply?.tour?.steps.length ?? 0) - 1;
    const next = e?.reply?.tour?.steps[state.tour.index + 1];
    if (next) services.prefetchSpeech?.(speechText(`${next.title}。${next.explain}`));
    services.speak(speechText(`${st.title}。${st.explain}`), () => {
      if (!last && stateRef.current.tour && `${stateRef.current.tour.requestId}:${stateRef.current.tour.index}` === tourKey) dispatch({ type: "tour_move", delta: 1 });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tourKey, speakOn]);

  // 読み上げ ON のときは、手を移るたびに題名と説明を読む
  const lessonForSpeech = lessons[state.lessonIndex];
  const stepForSpeech = lessonForSpeech?.steps[state.stepIndex];
  useEffect(() => {
    if (!speakOn || !services.speak || !stepForSpeech) return;
    services.speak(speechText(`${stepForSpeech.index + 1}。${stepForSpeech.content.title}。${stepForSpeech.content.text}`));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [speakOn, stepForSpeech?.stepId, state.lessonIndex]);

  const toggleSpeak = () => {
    if (!services.speak) {
      system("読み上げは未設定です（macOS の say が見つからない）。");
      return;
    }
    setSpeakOn((v) => !v);
  };

  const submit = (text: string) => {
    setInput("");
    if (!text.trim()) return;
    handleParsed(parseInput(text, lessonsRef.current[stateRef.current.lessonIndex]!));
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
      voiceNotice(`${v?.description ?? "音声入力は未設定"}。テキストで同じ操作ができます。`);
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
            voiceNotice(`${u.ended}　テキストで続けられます。`);
          }
        },
        speechHints(cur?.content),
      );
    } catch (e) {
      setRec("idle");
      voiceNotice(`録音を始められませんでした: ${(e as Error).message}`);
    }
  };

  const stopRecording = () => {
    const v = services.voice;
    if (!v || recRef.current !== "recording") return;
    holding.current = false;
    setRec("transcribing");
    v.stop()
      .then((text) => {
        const parsed = parseInput(text, lessonsRef.current[stateRef.current.lessonIndex]!);
        // 画面の操作（次の一手・戻る・図など）はすぐ実行する。質問は外部に送るので、確かめてから Enter
        if (parsed.kind === "command" || parsed.kind === "clarify") {
          voiceNotice(`音声: 「${text}」`);
          handleParsed(parsed);
          return;
        }
        setInput((prev) => (prev ? `${prev} ${text}` : text));
        setFocus("input");
        voiceNotice(`音声: 「${text}」　確かめて Enter で送ってください（直してもよい）。`);
      })
      .catch((e: Error) => voiceNotice(`${e.message}　テキストで続けられます。`))
      .finally(() => {
        setRec("idle");
        setLiveText("");
        setLevel(undefined);
      });
  };

  /** Ctrl+R（と閲覧モードの v）：押して話す／1 回押して話す の両方 */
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
      system("開ける AI の例はまだありません。");
      return;
    }
    dispatch({ type: "open_lesson", lessonIndex: idx });
  };

  const applySuggestion = () => {
    const last = [...stateRef.current.chat].reverse().find((e) => e.reply?.suggest);
    const s = last?.reply?.suggest;
    if (!s || last?.lessonId !== lessonsRef.current[stateRef.current.lessonIndex]?.content.id) {
      system("いまの教材への移動の提案はありません。");
      return;
    }
    dispatch({ type: "command", command: s });
  };

  const cycleProvider = () => {
    const i = services.providers.findIndex((p) => p.id === providerId);
    const p = services.providers[(i + 1) % services.providers.length]!;
    setProviderId(p.id);
    system(`チューターを ${p.label} にしました。${p.external ? `送信先: ${p.destination}` : p.destination}`);
  };

  useInput((ch, key) => {
    if (state.clarification) {
      if (key.escape) dispatch({ type: "clarify", clarification: null });
      const n = Number(ch);
      if (n >= 1 && n <= state.clarification.options.length) chooseClarification(n - 1);
      return;
    }
    // 自分で書く：Lean の列で編集する
    if (focus === "edit" && practice) {
      if (key.escape) return setFocus("browse");
      if (key.ctrl && ch === "t") return reviewPractice();
      if (key.ctrl && ch === "s") return (editPractice(flushAbbrev), runCheck(practice.template, editorText(flushAbbrev(practice.editor))));
      if (key.ctrl && ch === "l") return services.practice?.restart();
      if (key.ctrl && ch === "r") return toggleRecording();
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
      if (key.tab) return editPractice((e) => insertText(flushAbbrev(e), "  "));
      if (key.ctrl || key.meta || key.pageUp || key.pageDown) return;
      if (ch) editPractice((e) => insertText(e, ch));
      return;
    }
    if (key.ctrl && ch === "t") return reviewPractice();
    // 解説を開いているあいだ：→ Enter で次の段、← で前の段、Esc で閉じる（質問欄が空のとき・閲覧モード）
    if (state.tour && (focus === "browse" || input === "") && recording === "idle") {
      if (key.rightArrow || key.return || (focus === "browse" && (ch === "n" || ch === " "))) return (services.stopSpeaking?.(), dispatch({ type: "tour_move", delta: 1 }));
      if (key.leftArrow || (focus === "browse" && ch === "p")) return (services.stopSpeaking?.(), dispatch({ type: "tour_move", delta: -1 }));
      if (key.escape) return (services.stopSpeaking?.(), dispatch({ type: "tour_close" }));
    }
    // どちらのモードでも効くキー
    if (key.ctrl && ch === "n") return dispatch({ type: "command", command: { name: "next_step" } });
    if (key.ctrl && ch === "p") return dispatch({ type: "command", command: { name: "previous_step" } });
    if (key.ctrl && ch === "r") return toggleRecording();
    if (key.upArrow) return dispatch({ type: "move_line", delta: -1 });
    if (key.downArrow) return dispatch({ type: "move_line", delta: 1 });
    if (key.tab) return setFocus((f) => (f === "input" ? "browse" : "input"));

    if (focus === "input") {
      if (key.escape) return setFocus("browse");
      if (input === "" && key.leftArrow) return dispatch({ type: "command", command: { name: "previous_step" } });
      if (input === "" && key.rightArrow) return dispatch({ type: "command", command: { name: "next_step" } });
      if (key.return) return submit(input);
      if (key.backspace || key.delete) return setInput((v) => [...v].slice(0, -1).join(""));
      if (key.ctrl && ch === "u") return setInput("");
      if (key.ctrl || key.meta || key.leftArrow || key.rightArrow || key.pageUp || key.pageDown) return;
      // IME で確定した文字列や貼り付けはまとめて届く
      if (ch) setInput((v) => v + ch.replace(/[\r\n]+/g, " "));
      return;
    }
    // 閲覧モード
    if (key.escape || ch === "i" || key.return) return setFocus("input");
    if (key.rightArrow || ch === "n") return dispatch({ type: "command", command: { name: "next_step" } });
    if (key.leftArrow || ch === "p") return dispatch({ type: "command", command: { name: "previous_step" } });
    switch (ch) {
      case "j": return dispatch({ type: "move_line", delta: 1 });
      case "k": return dispatch({ type: "move_line", delta: -1 });
      case "d": return state.diagramEmphasis ? dispatch({ type: "clear_emphasis" }) : dispatch({ type: "command", command: { name: "highlight_diagram" } });
      case "t": return dispatch({ type: "toggle_tex" });
      case "e": return ask("この一手を説明して", "explain");
      case "h": return ask("答えは言わずヒントだけ", "hint");
      case "u": return dispatch({ type: "command", command: { name: "history_back" } });
      case "g": return applySuggestion();
      case "o": return openGenerated();
      case "m": return cycleProvider();
      case "s": return toggleSpeak();
      case "v": return toggleRecording();
      case "?": return setShowHelp((v) => !v);
      case "[": return dispatch({ type: "open_lesson", lessonIndex: Math.max(0, state.lessonIndex - 1) });
      case "]": return dispatch({ type: "open_lesson", lessonIndex: Math.min(lessons.length - 1, state.lessonIndex + 1) });
      case "1": return setTab("text");
      case "2": return setTab("lean");
      case "3": return setTab("tutor");
      case "w": return startPractice();
      case "r": {
        const last = [...stateRef.current.chat].reverse().find((e) => e.reply?.tour && e.lessonId === lessonsRef.current[stateRef.current.lessonIndex]?.content.id);
        return last?.requestId ? dispatch({ type: "tour_open", requestId: last.requestId }) : dispatch({ type: "notice", text: "開ける解説はまだありません（e で説明を頼む）。" });
      }
      case "x":
        if (practiceRef.current) {
          setPractice(null);
          system("書くのをやめました（書いた内容は、この教材で w を押すと戻ります）。");
        }
        return;
      case "q": return exit();
    }
  });

  // ---- 配置 ---------------------------------------------------------------
  const { columns, rows } = dims;
  const header = headerLines(lesson, step, state, columns - 2, lessons.length);
  const bodyHeight = Math.max(10, rows - header.length - 4);
  const layout: "wide" | "medium" | "narrow" = columns >= 170 ? "wide" : columns >= 110 ? "medium" : "narrow";
  const view = {
    provider,
    voiceText: `${services.voice?.description ?? "未設定"}${services.speakLabel ? `・読み上げ: ${services.speakLabel}` : ""}`,
    speakOn,
    recording,
  };

  // Lean の列：自分で書いているときは練習の画面、そうでなければ教材の Lean
  const practiceLesson = practice ? lessons.find((l) => l.content.id === practice.template.lessonId) : undefined;
  const leanPane = (w: number, h: number): Line[] =>
    tourLines(lesson, state, w, h, practice ? { lines: practice.editor.lines, label: "自分で書いたコード" } : undefined) ??
    (practice && practiceLesson ? practiceLines(practiceLesson, practice, leanStatus, focus === "edit", w, h) : leanLines(lesson, state, w, h));

  let body: React.ReactNode;
  if (layout === "wide") {
    const wText = Math.floor(columns * 0.34);
    const wLean = Math.floor(columns * 0.36);
    const wTutor = columns - wText - wLean - 6;
    body = (
      <Box flexDirection="row" gap={2}>
        <Lines lines={textbookLines(lesson, state, wText, bodyHeight)} width={wText} height={bodyHeight} />
        <Lines lines={leanPane(wLean, bodyHeight)} width={wLean} height={bodyHeight} />
        <Lines lines={showHelp ? helpLines(wTutor) : tutorLines(lesson, state, view, wTutor, bodyHeight)} width={wTutor} height={bodyHeight} />
      </Box>
    );
  } else if (layout === "medium") {
    const tutorH = Math.max(8, Math.floor(bodyHeight * 0.38));
    const topH = bodyHeight - tutorH;
    const wText = Math.floor((columns - 3) / 2);
    const wLean = columns - wText - 4;
    body = (
      <Box flexDirection="column">
        <Box flexDirection="row" gap={2}>
          <Lines lines={textbookLines(lesson, state, wText, topH)} width={wText} height={topH} />
          <Lines lines={leanPane(wLean, topH)} width={wLean} height={topH} />
        </Box>
        <Lines lines={showHelp ? helpLines(columns - 2) : tutorLines(lesson, state, view, columns - 2, tutorH)} width={columns - 2} height={tutorH} />
      </Box>
    );
  } else {
    const w = columns - 2;
    const tabs: Line = (["text", "lean", "tutor"] as Tab[]).map((t, i) => ({
      text: ` ${i + 1} ${t === "text" ? "教科書と図" : t === "lean" ? "Lean とゴール" : "チューター"} `,
      inverse: tab === t,
    }));
    const h = bodyHeight - 1;
    const pane = showHelp
      ? helpLines(w)
      : tab === "text"
        ? textbookLines(lesson, state, w, h)
        : tab === "lean"
          ? leanPane(w, h)
          : tutorLines(lesson, state, view, w, h);
    body = (
      <Box flexDirection="column">
        <Lines lines={[tabs]} width={w} height={1} />
        <Lines lines={pane} width={w} height={h} />
      </Box>
    );
  }

  const modeLabel = focus === "input" ? "質問" : focus === "edit" ? "書く" : "閲覧";
  return (
    <Box flexDirection="column" width={columns}>
      <Lines lines={header} width={columns - 2} height={header.length} />
      {body}
      <Box borderStyle="round" borderColor={focus === "input" ? "cyan" : "gray"} paddingX={1} width={columns}>
        <Text color={focus === "input" ? "cyan" : "gray"} bold>
          {modeLabel} ›{" "}
        </Text>
        {recording !== "idle" ? (
          <Text>
            <Text color="red" bold>{recording === "recording" ? `● ${levelBar(level)} ` : "… "}</Text>
            {input ? `${input} ` : ""}
            <Text color="yellow">
              {liveText ||
                (recording === "recording" ? (micReady ? `（${micName ? `${micName}で` : ""}聞いています…押したままなら離すと、1 回押しなら黙ると止まります）` : "（マイクを準備中…）") : "（文字にしています…）")}
            </Text>
          </Text>
        ) : input ? (
          <Text>
            {input}
            {focus === "input" ? <Text inverse> </Text> : null}
          </Text>
        ) : (
          <Text dimColor>
            {focus === "input"
              ? "ここ、何を証明してる？／次の一手／答えは言わずヒントだけ／自分で書く…"
              : focus === "edit"
                ? "Lean の列で書いています（Esc で閲覧、i で質問欄）"
                : "閲覧モード：n p で移動、w で自分で書く、? で操作一覧、i で質問に戻る"}
          </Text>
        )}
      </Box>
      {state.notice ? (
        <Text color="yellow" wrap="truncate">
          {state.notice.text}
        </Text>
      ) : state.tour && recording === "idle" && (focus === "browse" || input === "") ? (
        <Text color="cyan" wrap="truncate">
          解説中：→ / Enter 次の段 · ← 前の段 · Esc 閉じる · 質問を打てばそのまま聞ける
        </Text>
      ) : (
      <Text dimColor wrap="truncate">
        {focus === "input"
          ? `Enter 送信 · Ctrl+N/P 次/前 · ↑↓ Lean の行 · Ctrl+R 録音 · ${practice ? "Ctrl+T 書いたのを見てもらう · " : ""}Tab 閲覧モード · /help`
          : focus === "edit"
            ? "Enter 改行 · ←↑↓→ 移動 · Tab 字下げ · Ctrl+T チューターに見てもらう · Ctrl+S 検査 · Ctrl+L Lean 再起動 · Esc 閲覧"
            : `n/p 移動 · w 自分で書く${practice ? " · x やめる" : ""} · e 説明 · r 解説 · h ヒント · d 図 · o AI の例 · m チューター · [ ] 教材 · ? 操作 · q 終了`}
      </Text>
      )}
    </Box>
  );
}

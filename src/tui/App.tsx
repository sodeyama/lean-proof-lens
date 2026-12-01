import { Box, Text, useApp, useInput, useStdout } from "ink";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { parseInput, type Parsed } from "../core/commands.ts";
import { speechHints, speechText } from "../core/speech.ts";
import { initialState, reduce, type Action, type ViewState } from "../core/state.ts";
import { buildTutorRequest, fixedHintReply, type TutorMode, type TutorProvider } from "../core/tutor.ts";
import type { Lesson } from "../core/types.ts";
import type { VerifyResult } from "../node/generatedRunner.ts";
import { Lines, type Line } from "./lines.tsx";
import { headerLines, helpLines, leanLines, textbookLines, tutorLines } from "./panes.ts";

export interface VoiceService {
  supported: boolean;
  description: string;
  /** 話している途中の文字が onUpdate で届く（端末内音声認識のとき） */
  live?: boolean;
  start(onUpdate?: (u: { text: string; level?: number }) => void, hints?: string[]): void;
  stop(): Promise<string>;
  cancel(): void;
}

export interface Services {
  providers: TutorProvider[];
  initialProviderId?: string;
  voice?: VoiceService;
  speak?: (text: string) => void;
  stopSpeaking?: () => void;
  verifyGenerated?: (gen: NonNullable<import("../core/tutor.ts").TutorReply["lean"]>, meta: { title: string; question: string }) => Promise<VerifyResult>;
  newRequestId?: () => string;
}

export interface AppProps {
  lessons: Lesson[];
  services: Services;
  initialLesson?: number;
  /** テスト用に画面の大きさを固定する */
  size?: { columns: number; rows: number };
  startupMessages?: string[];
}

type Focus = "input" | "browse";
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
  const [recording, setRecording] = useState<"idle" | "recording" | "transcribing">("idle");
  const [liveText, setLiveText] = useState("");
  const [level, setLevel] = useState<number | undefined>(undefined);
  const [showHelp, setShowHelp] = useState(false);
  const [dims, setDims] = useState({ columns: size?.columns ?? stdout.columns ?? 120, rows: size?.rows ?? stdout.rows ?? 40 });
  const hintCount = useRef(0);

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
    (question: string, mode?: TutorMode) => {
      const s = stateRef.current;
      const l = lessonsRef.current[s.lessonIndex]!;
      const st = l.steps[s.stepIndex]!;
      const requestId = services.newRequestId?.() ?? `r${++reqCounter}-${Date.now()}`;
      const recent = s.chat
        .filter((e) => e.role === "tutor" && e.lessonId === l.content.id && e.requestId)
        .slice(-2)
        .map((e) => ({ q: s.chat.find((u) => u.role === "user" && u.requestId === e.requestId)?.text ?? "", a: e.text }));
      const req = buildTutorRequest(l, st, question, { requestId, mode, recent });
      dispatch({ type: "tutor_request", requestId, lessonId: l.content.id, stepId: st.stepId, question });
      const p = provider;
      p.ask(req)
        .then((reply) => {
          dispatch({ type: "tutor_reply", requestId, lessonId: l.content.id, stepId: st.stepId, reply, source: p.id, isAI: p.isAI });
          if (speakOn && services.speak) services.speak(speechText([reply.answer, reply.hint].filter(Boolean).join("。")));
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
            const reply = fixedHintReply(l, st.stepId, req.mode, hintCount.current++);
            dispatch({ type: "tutor_reply", requestId: `${requestId}-fixed`, lessonId: l.content.id, stepId: st.stepId, reply, source: "fixed", isAI: false });
          }
        });
    },
    [provider, services, speakOn],
  );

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

  const toggleRecording = () => {
    const v = services.voice;
    if (!v || !v.supported) {
      system(`${v?.description ?? "音声入力は未設定"}。テキストとボタンで同じ操作ができます。`);
      return;
    }
    if (recording === "idle") {
      try {
        // 読み上げをマイクが拾わないように止める
        services.stopSpeaking?.();
        setLiveText("");
        setLevel(undefined);
        const cur = lessonsRef.current[stateRef.current.lessonIndex];
        v.start(
          (u) => {
            setLiveText(u.text);
            if (u.level !== undefined) setLevel(u.level);
          },
          speechHints(cur?.content),
        );
        setRecording("recording");
      } catch (e) {
        system(`録音を始められませんでした: ${(e as Error).message}`);
      }
      return;
    }
    if (recording === "recording") {
      setRecording("transcribing");
      v.stop()
        .then((text) => {
          const parsed = parseInput(text, lessonsRef.current[stateRef.current.lessonIndex]!);
          // 画面の操作（次の一手・戻る・図など）はすぐ実行する。質問は外部に送るので、確かめてから Enter
          if (parsed.kind === "command" || parsed.kind === "clarify") {
            system(`音声: 「${text}」`);
            handleParsed(parsed);
            return;
          }
          setInput((prev) => (prev ? `${prev} ${text}` : text));
          setFocus("input");
          system(`音声: 「${text}」　確かめて Enter で送ってください（直してもよい）。`);
        })
        .catch((e: Error) => system(`${e.message}　テキストで続けられます。`))
        .finally(() => {
          setRecording("idle");
          setLiveText("");
          setLevel(undefined);
        });
    }
  };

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
    voiceText: services.voice?.description ?? "未設定",
    speakOn,
    recording,
  };

  let body: React.ReactNode;
  if (layout === "wide") {
    const wText = Math.floor(columns * 0.34);
    const wLean = Math.floor(columns * 0.36);
    const wTutor = columns - wText - wLean - 6;
    body = (
      <Box flexDirection="row" gap={2}>
        <Lines lines={textbookLines(lesson, state, wText, bodyHeight)} width={wText} height={bodyHeight} />
        <Lines lines={leanLines(lesson, state, wLean, bodyHeight)} width={wLean} height={bodyHeight} />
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
          <Lines lines={leanLines(lesson, state, wLean, topH)} width={wLean} height={topH} />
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
          ? leanLines(lesson, state, w, h)
          : tutorLines(lesson, state, view, w, h);
    body = (
      <Box flexDirection="column">
        <Lines lines={[tabs]} width={w} height={1} />
        <Lines lines={pane} width={w} height={h} />
      </Box>
    );
  }

  const modeLabel = focus === "input" ? "質問" : "閲覧";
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
            <Text color="yellow">{liveText || (recording === "recording" ? "（聞いています…話し終えたら Ctrl+R）" : "（文字にしています…）")}</Text>
          </Text>
        ) : input ? (
          <Text>
            {input}
            {focus === "input" ? <Text inverse> </Text> : null}
          </Text>
        ) : (
          <Text dimColor>
            {focus === "input" ? "ここ、何を証明してる？／次の一手／答えは言わずヒントだけ…" : "閲覧モード：n p で移動、? で操作一覧、i で質問に戻る"}
          </Text>
        )}
      </Box>
      <Text dimColor wrap="truncate">
        {focus === "input"
          ? "Enter 送信 · Ctrl+N/P 次/前 · ↑↓ Lean の行 · Ctrl+R 録音 · Tab 閲覧モード · /help"
          : "n/p 移動 · e 説明 · h ヒント · d 図 · u 履歴 · o AI の例 · m チューター · [ ] 教材 · ? 操作 · q 終了"}
      </Text>
    </Box>
  );
}

/**
 * 画面全体で共有する選択状態（いまの一手）と会話。純粋な reducer なので TUI でも Web でも使える。
 *
 * 大事な約束：チューターの返答（TUTOR_REPLY）は、選択中の一手を動かさない。
 * 古い依頼への返答が後から届いても、画面は勝手に移動しない。
 */
import type { Command } from "./commands.ts";
import { tr } from "./i18n.ts";
import { findStep, pageLabel, pageOf, stepAtLine } from "./lesson.ts";
import type { TutorReply } from "./tutor.ts";
import type { Lesson } from "./types.ts";

export type GeneratedStatus =
  | { state: "checking" }
  | { state: "rejected"; reason: string }
  | { state: "failed"; problems: string[] }
  | { state: "verified"; lessonId: string };

export interface ChatEntry {
  id: number;
  /** チューターへの依頼 ID（返答・生成物の状態をひも付ける） */
  requestId?: string;
  role: "user" | "tutor" | "system";
  text: string;
  lessonId: string | null;
  stepId: string | null;
  /** 返答の出どころ（claude / codex / fixed …） */
  source?: string;
  isAI?: boolean;
  reply?: TutorReply;
  generated?: GeneratedStatus;
  /** 声のチューター（Gemini Live）が画面に出した Markdown（show_on_screen。届いた順） */
  screen?: string[];
}

export interface Position {
  lessonIndex: number;
  stepIndex: number;
}

export interface Clarification {
  prompt: string;
  options: { label: string; action: Action }[];
}

export interface ViewState {
  lessonIndex: number;
  stepIndex: number;
  /** Lean ペインのカーソル行（null なら選択中の手の先頭） */
  leanLine: number | null;
  history: Position[];
  /** 図の強調（highlight_diagram）。regionId があればその領域だけ */
  diagramEmphasis: { regionId?: string } | null;
  showTexSource: boolean;
  chat: ChatEntry[];
  pending: { requestId: string; lessonId: string; stepId: string } | null;
  clarification: Clarification | null;
  nextEntryId: number;
  /** 開いている解説の道のり（チューターの返答の requestId と、いまの段） */
  tour: { requestId: string; lessonId: string; index: number } | null;
  /** 会話に残さない短い知らせ（「これが最後の一手です」など） */
  notice: { text: string; id: number } | null;
  /** チューターが返した確認の質問（次の発言をその答えとして扱う。Esc でとばす） */
  check: { requestId: string; question: string; lessonId: string; stepId: string } | null;
}

export type Action =
  | { type: "command"; command: Command }
  | { type: "move_line"; delta: number }
  | { type: "select_line"; line: number }
  | { type: "open_lesson"; lessonIndex: number }
  | { type: "toggle_tex" }
  | { type: "clear_emphasis" }
  | { type: "tutor_request"; requestId: string; lessonId: string; stepId: string; question: string }
  | { type: "tutor_reply"; requestId: string; lessonId: string; stepId: string; reply: TutorReply; source: string; isAI: boolean }
  | { type: "tutor_error"; requestId: string; message: string }
  | { type: "system"; text: string }
  | { type: "clarify"; clarification: Clarification | null }
  | { type: "generated_status"; requestId: string; status: GeneratedStatus }
  | { type: "tour_open"; requestId: string }
  | { type: "tour_move"; delta: number }
  | { type: "tour_close" }
  | { type: "notice"; text: string | null }
  | { type: "check_clear" }
  /** 声のチューター：発言の文字を足す（key ごとに一つの発言。無ければ作る） */
  | { type: "live_text"; key: string; role: "user" | "tutor"; text: string; lessonId: string; stepId: string }
  /** 声のチューター：画面に出す Markdown を足す */
  | { type: "live_screen"; key: string; markdown: string; lessonId: string; stepId: string };

export function initialState(lessonIndex = 0): ViewState {
  return {
    lessonIndex,
    stepIndex: 0,
    leanLine: null,
    history: [],
    diagramEmphasis: null,
    showTexSource: false,
    chat: [],
    pending: null,
    clarification: null,
    nextEntryId: 1,
    tour: null,
    notice: null,
    check: null,
  };
}

function notice(state: ViewState, text: string): ViewState {
  return { ...state, notice: { text, id: (state.notice?.id ?? 0) + 1 } };
}

/** 開いているツアーの返答 */
export function tourReply(state: ViewState): ChatEntry | undefined {
  const t = state.tour;
  return t ? state.chat.find((e) => e.role === "tutor" && e.requestId === t.requestId && e.reply?.tour) : undefined;
}

function push(state: ViewState, entry: Omit<ChatEntry, "id">): ViewState {
  return { ...state, chat: [...state.chat, { ...entry, id: state.nextEntryId }], nextEntryId: state.nextEntryId + 1 };
}

function moveTo(state: ViewState, pos: Position): ViewState {
  if (pos.lessonIndex === state.lessonIndex && pos.stepIndex === state.stepIndex) return { ...state, leanLine: null };
  return {
    ...state,
    tour: null,
    lessonIndex: pos.lessonIndex,
    stepIndex: pos.stepIndex,
    leanLine: null,
    diagramEmphasis: null,
    history: [...state.history, { lessonIndex: state.lessonIndex, stepIndex: state.stepIndex }].slice(-100),
  };
}

/** 同じ教材の中で手を移す。別の定理（ページ）に入ったら、どの定理かを知らせる */
function moveStep(state: ViewState, lesson: Lesson, stepIndex: number): ViewState {
  const moved = moveTo(state, { lessonIndex: state.lessonIndex, stepIndex });
  if (pageOf(lesson, stepIndex).page === pageOf(lesson, state.stepIndex).page) return moved;
  return notice(moved, tr(`${pageLabel(lesson, stepIndex)} のページに移りました。`, `Moved to ${pageLabel(lesson, stepIndex)}.`));
}

export function currentLesson(state: ViewState, lessons: Lesson[]): Lesson | undefined {
  return lessons[state.lessonIndex];
}

export function reduce(state: ViewState, action: Action, lessons: Lesson[]): ViewState {
  const lesson = lessons[state.lessonIndex];
  switch (action.type) {
    case "command": {
      if (!lesson) return state;
      const c = action.command;
      switch (c.name) {
        case "next_step":
          if (state.stepIndex >= lesson.steps.length - 1) return notice(state, tr("これが最後の一手です。", "This is the last step."));
          return moveStep(state, lesson, state.stepIndex + 1);
        case "previous_step":
          if (state.stepIndex <= 0) return notice(state, tr("これが最初の一手です。", "This is the first step."));
          return moveStep(state, lesson, state.stepIndex - 1);
        case "go_to_step": {
          const s = findStep(lesson, c.stepId);
          if (!s) return push(state, { role: "system", text: tr(`そのステップはありません（${c.stepId}）。`, `No such step (${c.stepId}).`), lessonId: lesson.content.id, stepId: null });
          return moveStep(state, lesson, s.index);
        }
        case "highlight_diagram":
          return { ...state, diagramEmphasis: { regionId: c.regionId } };
        case "history_back": {
          const prev = state.history[state.history.length - 1];
          if (!prev) return notice(state, tr("戻れる履歴がありません。", "No history to go back to."));
          return { ...state, tour: null, lessonIndex: prev.lessonIndex, stepIndex: prev.stepIndex, leanLine: null, diagramEmphasis: null, history: state.history.slice(0, -1) };
        }
      }
      return state;
    }
    case "move_line": {
      if (!lesson) return state;
      const lines = lesson.proof.source.split("\n").length;
      const cur = state.leanLine ?? lesson.steps[state.stepIndex]?.proof.range.start.line ?? 1;
      return reduce(state, { type: "select_line", line: Math.max(1, Math.min(lines, cur + action.delta)) }, lessons);
    }
    case "select_line": {
      // Lean の行 → その行を含む手を選ぶ（なければカーソルだけ動かす）
      if (!lesson) return state;
      const s = stepAtLine(lesson, action.line);
      if (!s || s.index === state.stepIndex) return { ...state, leanLine: action.line };
      return { ...moveTo(state, { lessonIndex: state.lessonIndex, stepIndex: s.index }), leanLine: action.line };
    }
    case "open_lesson":
      if (!lessons[action.lessonIndex]) return state;
      return moveTo(state, { lessonIndex: action.lessonIndex, stepIndex: 0 });
    case "toggle_tex":
      return { ...state, showTexSource: !state.showTexSource };
    case "clear_emphasis":
      return { ...state, diagramEmphasis: null };
    case "tutor_request":
      return {
        ...push(state, { role: "user", requestId: action.requestId, text: action.question, lessonId: action.lessonId, stepId: action.stepId }),
        pending: { requestId: action.requestId, lessonId: action.lessonId, stepId: action.stepId },
      };
    case "tutor_reply": {
      // 選択状態（lessonIndex / stepIndex）には触れない
      const next = push(state, {
        role: "tutor",
        requestId: action.requestId,
        text: action.reply.answer,
        lessonId: action.lessonId,
        stepId: action.stepId,
        source: action.source,
        isAI: action.isAI,
        reply: action.reply,
      });
      // 解説の道のりがあれば開く（いまの教材についての返答だけ。選択中の一手は動かさない）
      const openTour = !!action.reply.tour && lessons[state.lessonIndex]?.content.id === action.lessonId;
      return {
        ...next,
        pending: state.pending?.requestId === action.requestId ? null : state.pending,
        tour: openTour ? { requestId: action.requestId, lessonId: action.lessonId, index: 0 } : state.tour,
        // 確認の質問があれば、次の発言をその答えとして扱う（なければ前の問いを片付ける）
        check: action.reply.check ? { requestId: action.requestId, question: action.reply.check, lessonId: action.lessonId, stepId: action.stepId } : null,
      };
    }
    case "tutor_error": {
      const next = push(state, { role: "system", text: action.message, lessonId: null, stepId: null });
      return { ...next, pending: state.pending?.requestId === action.requestId ? null : state.pending };
    }
    case "system":
      return push(state, { role: "system", text: action.text, lessonId: null, stepId: null });
    case "live_text":
    case "live_screen": {
      const role = action.type === "live_text" ? action.role : "tutor";
      const i = state.chat.findIndex((e) => e.requestId === action.key && e.role === role);
      const base = i >= 0 ? state.chat[i]! : null;
      const next: Omit<ChatEntry, "id"> = {
        ...(base ?? { role, requestId: action.key, text: "", lessonId: action.lessonId, stepId: action.stepId, source: "Gemini Live", isAI: true }),
        ...(action.type === "live_text" ? { text: (base?.text ?? "") + action.text } : { screen: [...(base?.screen ?? []), action.markdown] }),
      };
      if (base) return { ...state, chat: state.chat.map((e, j) => (j === i ? { ...next, id: base.id } : e)) };
      return push(state, next);
    }
    case "clarify":
      return { ...state, clarification: action.clarification };
    case "tour_open": {
      const e = state.chat.find((x) => x.role === "tutor" && x.requestId === action.requestId && x.reply?.tour);
      return e?.lessonId ? { ...state, tour: { requestId: action.requestId, lessonId: e.lessonId, index: 0 } } : notice(state, tr("開ける解説はありません。", "No walkthrough to open."));
    }
    case "tour_move": {
      const e = tourReply(state);
      if (!state.tour || !e?.reply?.tour) return state;
      const n = e.reply.tour.steps.length;
      const index = state.tour.index + action.delta;
      if (index < 0) return notice(state, tr("解説の最初の段です。", "This is the first part of the walkthrough."));
      if (index >= n) return { ...notice(state, tr("解説はここまでです（Esc で閉じる）。", "End of the walkthrough (Esc to close).")), tour: { ...state.tour, index: n - 1 } };
      return { ...state, tour: { ...state.tour, index } };
    }
    case "check_clear":
      return { ...state, check: null };
    case "tour_close":
      return { ...state, tour: null };
    case "notice":
      return action.text ? notice(state, action.text) : { ...state, notice: null };
    case "generated_status":
      return { ...state, chat: state.chat.map((e) => (e.role === "tutor" && e.requestId === action.requestId ? { ...e, generated: action.status } : e)) };
  }
}

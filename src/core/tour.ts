/**
 * 解説の道のり（ツアー）。チューターの説明を数段に分け、段ごとに真ん中のペインを切り替えて見せる。
 * 段は「Lean のどの行を見るか（または前後の状態のどちらを見るか）」と、その説明・数式からなる。
 * AI の返答の行番号は、実在する範囲かを検査してから使う。固定ヒントでも、教材の説明から段を作る。
 */
import { inlineToPlain } from "./tex.ts";
import { tr } from "./i18n.ts";
import type { JoinedStep } from "./types.ts";

export type TourFocus =
  | { kind: "lines"; start: number; end: number; /** 行の中でさらに強く光らせる部分（その行に実在するときだけ） */ text?: string }
  | { kind: "goals"; which: "before" | "after" }
  | { kind: "none" };

export interface TourStep {
  title: string;
  /** 説明（$…$ の数式を含んでよい） */
  explain: string;
  focus: TourFocus;
  /** 別行立てで見せる数式（TeX、$ なし） */
  tex: string | null;
}

export interface Tour {
  /** lesson：教材の Lean ファイルの行、practice：学習者が書いた行 */
  target: "lesson" | "practice";
  steps: TourStep[];
}

export const TOUR_SCHEMA = {
  type: ["object", "null"],
  additionalProperties: false,
  required: ["target", "steps"],
  description: "説明を 2〜6 段に分け、段ごとに画面の真ん中で見せる場所を指す。短い質問なら null でよい",
  properties: {
    target: { type: "string", enum: ["lesson", "practice"], description: "lesson は教材の Lean（宣言全体の行番号）、practice は学習者が書いたコードの行番号" },
    steps: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title", "explain", "start_line", "end_line", "focus_text", "goals", "tex"],
        properties: {
          title: { type: "string", description: "この段の見出し（20 字以内）" },
          explain: { type: "string", description: "この段の説明（2〜4 文。数式は $…$）" },
          start_line: { type: ["integer", "null"], description: "光らせる最初の行（与えたコードの行番号）。行を指さないなら null" },
          end_line: { type: ["integer", "null"] },
          focus_text: { type: ["string", "null"], description: "その行の中で特に見てほしい部分（コードからそのまま写す。例 \"(A B : Set α)\"）。行全体なら null" },
          goals: { type: "string", enum: ["none", "before", "after"], description: "前後の状態（Lean の出力）を見せるなら before / after" },
          tex: { type: ["string", "null"], description: "別行立てで見せる数式（TeX、$ なし）" },
        },
      },
    },
  },
} as const;

/** モデルの返答のツアーを検査する。行番号が範囲外の段は行を指さない段にする。段が無ければ null */
export function parseTour(raw: unknown, limits: { lessonLines: number; practiceLines: number | null; lessonSource?: string; practiceSource?: string }): Tour | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const target = r.target === "practice" && limits.practiceLines !== null ? "practice" : "lesson";
  const max = target === "practice" ? limits.practiceLines! : limits.lessonLines;
  if (!Array.isArray(r.steps)) return null;
  const steps: TourStep[] = [];
  for (const s of r.steps.slice(0, 8) as Record<string, unknown>[]) {
    if (!s || typeof s.explain !== "string" || !s.explain.trim()) continue;
    const a = Number(s.start_line);
    const b = Number(s.end_line ?? s.start_line);
    let focus: TourFocus = { kind: "none" };
    if (s.goals === "before" || s.goals === "after") focus = { kind: "goals", which: s.goals };
    if (Number.isInteger(a) && a >= 1 && a <= max) {
      const end = Number.isInteger(b) && b >= a && b <= max ? b : a;
      focus = { kind: "lines", start: a, end };
      // 指した部分が、その行に本当にあるときだけ使う
      const src = (target === "practice" ? limits.practiceSource : limits.lessonSource)?.split("\n").slice(a - 1, end).join("\n");
      if (typeof s.focus_text === "string" && s.focus_text.trim() && src?.includes(s.focus_text.trim())) focus.text = s.focus_text.trim();
    }
    steps.push({
      title: typeof s.title === "string" && s.title.trim() ? s.title.trim().slice(0, 40) : `${steps.length + 1}`,
      explain: s.explain.trim(),
      focus,
      tex: typeof s.tex === "string" && s.tex.trim() ? s.tex.trim() : null,
    });
  }
  return steps.length > 0 ? { target, steps } : null;
}

/** 固定ヒント（AI ではない）でも、教材に書いた説明から一手の解説を段に分ける */
export function fixedTour(step: JoinedStep): Tour {
  const r = step.proof.range;
  const lines = { kind: "lines", start: r.start.line, end: r.end.line } as const;
  const steps: TourStep[] = [
    { title: tr("紙の証明では", "On paper"), explain: step.content.text, focus: lines, tex: step.tex[0]?.tex ?? null },
    {
      title: tr("前の状態", "Before"),
      explain: tr(
        `この一手の前に示すべきことは、下の ⊢ の右です。${step.proof.goalsBefore.length > 1 ? `ゴールは ${step.proof.goalsBefore.length} つあります。` : ""}`,
        `Before this step, what to prove is the right of ⊢ below.${step.proof.goalsBefore.length > 1 ? ` There are ${step.proof.goalsBefore.length} goals.` : ""}`,
      ),
      focus: { kind: "goals", which: "before" },
      tex: null,
    },
    { title: tr("Lean の書き方", "How it is written in Lean"), explain: step.content.syntax, focus: lines, tex: null },
    { title: tr("何が変わったか", "What changed"), explain: step.content.changed, focus: { kind: "goals", which: "after" }, tex: null },
    { title: tr("なぜ正当か", "Why it is valid"), explain: step.content.why, focus: lines, tex: step.tex[1]?.tex ?? null },
  ];
  return { target: "lesson", steps: steps.filter((s) => inlineToPlain(s.explain).trim() !== "") };
}

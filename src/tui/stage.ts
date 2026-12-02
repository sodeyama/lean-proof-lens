/**
 * 一手の表示の部品：Lean の行の色分け、一手のコードの行、前後の状態の全部（レンズで「Lean の状態」に寄ったとき）。
 */
import { diffGoals, type GoalView } from "../core/goalDiff.ts";
import { glossForCode, isMarkerOrCommentLine, tokenizeLean, type TokenKind } from "../core/leanGloss.ts";
import { isAutoName, readHyp, readTarget } from "../core/leanReading.ts";
import { definitionsIn, localized } from "../core/definitions.ts";
import type { ViewState } from "../core/state.ts";
import type { Lesson } from "../core/types.ts";
import stringWidth from "string-width";
import { tr } from "../core/i18n.ts";
import { plain, sideBySide, wrapSegs, type Line, type Seg } from "./lines.tsx";
import { C, diagramLines, displayMath, inline } from "./panes.ts";

function box(title: string, width: number, color: string = C.accent): Line {
  return [{ text: `── ${title} `, bold: true, color }, { text: "─".repeat(Math.max(0, width - stringWidth(title) - 4)), dim: true }];
}

function goalView(views: GoalView[], width: number, side: "before" | "after", emptyText: string, shared: Set<string>): Line[] {
  if (views.length === 0) return [plain(`  ${emptyText}`, { color: "green", bold: true })];
  const out: Line[] = [];
  views.forEach((v, i) => {
    if (views.length > 1) out.push(plain(tr(`  ゴール ${i + 1}/${views.length}`, `  Goal ${i + 1}/${views.length}`), { dim: true }));
    for (const h of v.hyps) {
      // 前後で共通の仮定は上にまとめて出したので、ここでは省く
      if (shared.has(`${h.hyp.name}:${h.hyp.type}`)) continue;
      const isNew = h.mark === "new";
      out.push(...wrapSegs([{ text: isNew ? "+ " : "  ", color: "green", bold: true }, { text: h.hyp.name, bold: true, dim: h.hyp.inaccessible, color: isNew ? "green" : undefined }, { text: " : " }, { text: h.hyp.type, color: isNew ? "green" : undefined }], width, "      "));
      out.push(...wrapSegs([{ text: tr("    （", "    ("), dim: true }, { text: readHyp(h.hyp.name, h.hyp.type), dim: true }, { text: isNew ? tr("。この一手で使えるようになった）", "; available from this step)") : tr("）", ")"), dim: true }], width, "     "));
    }
    const target: Seg =
      side === "before" && v.mark === "gone"
        ? { text: v.goal.target, color: "red", strike: true }
        : side === "after" && v.mark === "new"
          ? { text: v.goal.target, color: "green", bold: true }
          : { text: v.goal.target, bold: true };
    out.push(...wrapSegs([{ text: "  ⊢ ", color: C.hl, bold: true }, target], width, "    "));
    out.push(...wrapSegs([{ text: tr("    読み：", "    Reading: "), color: C.accent }, { text: readTarget(v.goal.target), bold: side === "after" && v.mark === "new" }], width, "          "));
    if (/x_\d|✝/.test(v.goal.target)) out.push(plain(tr("    （x_1 などは Lean が自動で付けた名前）", "    (names like x_1 were made up by Lean)"), { dim: true }));
  });
  return out;
}

const TOKEN_COLOR: Record<TokenKind, string | undefined> = {
  keyword: "magenta",
  tactic: "cyan",
  lemma: "blue",
  comment: "gray",
  symbol: undefined,
  name: undefined,
  space: undefined,
};

/** Lean の 1 行を色分けした断片にする */
export function leanSegs(text: string, mode: "done" | "current" | "future"): Seg[] {
  return tokenizeLean(text).map((t) => ({
    text: t.text,
    color: mode === "future" ? undefined : TOKEN_COLOR[t.kind],
    bold: mode === "current" && t.kind !== "comment",
    dim: mode === "future" || t.kind === "comment",
  }));
}

/** Lean の一手の表示用の行（印の行を隠し、「· -- @step」の「·」は次の行の頭に付ける） */
export function stepCodeLines(src: string[], from: number, to: number): string[] {
  const out: string[] = [];
  let bullet: string | null = null;
  for (let ln = from; ln <= to; ln++) {
    const raw = src[ln - 1] ?? "";
    const b = /^(\s*)·\s*--/.exec(raw);
    if (b) {
      bullet = b[1]!;
      continue;
    }
    if (isMarkerOrCommentLine(raw) || raw.trim() === "") continue;
    out.push(bullet !== null ? `${bullet}· ${raw.trimStart()}` : raw);
    bullet = null;
  }
  return out;
}

/** 一手の前後の状態の全部（仮定・ゴールの差分、Lean の言葉、読み方、出てくる定義、何が変わったか・なぜ、図） */
export function stepStateLines(lesson: Lesson, state: ViewState, width: number, height: number): Line[] {
  const step = lesson.steps[state.stepIndex]!;
  const lines: Line[] = [];
  const diff = diffGoals(step.proof.goalsBefore, step.proof.goalsAfter);
  // 前後の状態の差分
  lines.push([...box(tr("この一手で、示すことがどう変わったか（Lean の出力）", "How this step changes the goal (Lean output)"), Math.min(width, 56)), { text: `  ${diff.summary}`, color: C.hl, bold: true }]);
  lines.push([]);
  lines.push(...wrapSegs([{ text: tr("  ⊢ の右が「いま示すこと（ゴール）」、その上に並ぶ「名前 : 内容」が「使ってよい仮定」。赤の取り消し線はこの一手で消えた（示し終えた・言い換えた）もの、緑は新しく出たもの。", "  Right of ⊢ is what to prove now (the goal); the \"name : content\" lines above it are the hypotheses you may use. Red strikethrough is what this step removed (proved or restated); green is new."), dim: true }], width, "  "));
  lines.push([]);
  const last = lesson.steps.filter((s) => s.proof.decl === step.proof.decl).at(-1);
  const closed = last?.stepId === step.stepId ? tr("証明が完了した", "Proof complete") : tr("この枝は閉じた", "This branch is closed");
  // 前の最初のゴールの仮定のうち、後のどのゴールにも同じものがあるものは「共通の仮定」として一度だけ出す
  const key = (h: { name: string; type: string }) => `${h.name}:${h.type}`;
  const firstBefore = diff.before[0]?.goal.hyps ?? [];
  const sharedHyps = firstBefore.filter((h) => diff.after.length > 0 && diff.after.every((a) => a.goal.hyps.some((x) => key(x) === key(h))));
  const shared = new Set(sharedHyps.map(key));
  if (sharedHyps.length > 0) {
    lines.push(plain(tr("  使ってよい仮定（この一手の前後で同じ）", "  Hypotheses you may use (same before and after)"), { bold: true, color: C.accent }));
    for (const h of sharedHyps) {
      lines.push(...wrapSegs([{ text: "    " }, { text: h.name, bold: true, dim: isAutoName(h.name) }, { text: " : " }, { text: h.type }, { text: `   ${readHyp(h.name, h.type)}`, dim: true }], width, "        "));
    }
    lines.push([]);
  }
  if (width >= 80) {
    const colW = Math.floor((width - 3) / 2);
    const left = [plain(tr("  この一手の前に示すこと", "  To prove before this step"), { bold: true, color: C.accent }), ...goalView(diff.before, colW, "before", tr("ゴールなし", "No goals"), shared)];
    const right = [plain(tr("  この一手の後に示すこと", "  To prove after this step"), { bold: true, color: C.accent }), ...goalView(diff.after, colW, "after", closed, shared)];
    lines.push(...sideBySide(left, right, colW, 3));
  } else {
    lines.push(plain(tr("  この一手の前に示すこと", "  To prove before this step"), { bold: true, color: C.accent }), ...goalView(diff.before, width, "before", tr("ゴールなし", "No goals"), shared));
    lines.push(plain(tr("  この一手の後に示すこと", "  To prove after this step"), { bold: true, color: C.accent }), ...goalView(diff.after, width, "after", closed, shared));
  }

  // いまの手で使ったタクティク・補題の意味と、読み方・この手の数式（まとまりごとに空行を入れて読みやすく）
  const src0 = lesson.proof.source.split("\n");
  const code0 = src0.slice(step.proof.range.start.line - 1, step.proof.range.end.line).join("\n");
  lines.push([]);
  const glosses = glossForCode(code0);
  if (glosses.length > 0) {
    lines.push(plain(tr("  この手で使っている Lean の言葉", "  Lean terms used in this step"), { bold: true, color: C.accent }));
    for (const g of glosses) {
      lines.push(...wrapSegs([{ text: "    " }, { text: g.term, color: g.kind === "tactic" ? "cyan" : "blue", bold: true }, { text: "   " }, { text: g.meaning }], width, "        "));
    }
    lines.push([]);
  }
  if (step.content.syntax) {
    lines.push(plain(tr("  読み方", "  How to read it"), { bold: true, color: C.accent }));
    lines.push(...wrapSegs([{ text: "    " }, ...inline(step.content.syntax, width - 6)], width, "    "));
    lines.push([]);
  }
  if (step.tex.length > 0) {
    for (const t of step.tex) lines.push(...displayMath(t.tex, state, width));
    lines.push([]);
  }
  // この手に出てくる定義（紙の定義。辞書にあるものだけ。前後の状態のあとに）
  const goalsText = [...step.proof.goalsBefore, ...step.proof.goalsAfter].map((g) => g.pp).join("\n");
  const defs = definitionsIn(`${code0}\n${goalsText}`).slice(0, 3).map(localized);
  if (defs.length > 0) {
    lines.push(plain(tr("  この手に出てくる定義", "  Definitions in this step"), { bold: true, color: C.accent }));
    for (const d of defs) {
      lines.push(...wrapSegs([{ text: "    " }, { text: d.title, bold: true }, { text: tr(`   （Lean：${d.lean.filter((x) => /[A-Za-z]/.test(x)).join("・") || d.lean[0]}）`, `   (Lean: ${d.lean.filter((x) => /[A-Za-z]/.test(x)).join(", ") || d.lean[0]})`), dim: true }], width, "      "));
      lines.push(...wrapSegs([{ text: "      " }, ...inline(d.paper, width - 8)], width, "      "));
    }
    lines.push([]);
  }

  // 何が変わったか・なぜ（短く）
  const notes: Line[] = [[]];
  const field = (name: string, text: string) => {
    if (!text) return;
    notes.push(plain(`  ${name}`, { bold: true, color: C.accent }));
    notes.push(...wrapSegs([{ text: "    " }, ...inline(text, width - 6)], width, "    "));
    notes.push([]);
  };
  field(tr("何が変わったか", "What changed"), step.content.changed);
  field(lesson.generated ? tr("なぜ（AI）", "Why (AI)") : tr("なぜ正当か", "Why it is valid"), step.content.why);
  const room = height - lines.length;
  lines.push(...notes.slice(0, Math.max(0, room)));

  // 図（余白があれば）
  const left = height - lines.length;
  if (left >= 10 && lesson.content.diagram.kind !== "none") {
    lines.push([]);
    lines.push(...diagramLines(lesson, step, state, width, left - 1));
  }
  return lines;
}

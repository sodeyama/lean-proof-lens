/**
 * ステージ（学習画面の左 2/3）。「いま話している一手」だけを大きく見せる。
 *   紙の証明（組版した数式と一文）→ Lean の該当行（光る）→ 前後の状態の差分（消えた・出たゴール、増えた仮定に色）
 * 解説の道のりが開いていれば、その段の場面（tourLines）を、自分で書いているときは練習の画面を出す（App が選ぶ）。
 */
import { diffGoals, type GoalView } from "../core/goalDiff.ts";
import { glossForCode, isMarkerOrCommentLine, tokenizeLean, type TokenKind } from "../core/leanGloss.ts";
import { isAutoName, readHyp, readTarget } from "../core/leanReading.ts";
import { definitionsIn } from "../core/definitions.ts";
import type { ViewState } from "../core/state.ts";
import type { Lesson } from "../core/types.ts";
import { pageLabel, pageOf } from "../core/lesson.ts";
import stringWidth from "string-width";
import { clipLine, plain, sideBySide, wrapSegs, type Line, type Seg } from "./lines.tsx";
import { C, diagramLines, displayMath, inline } from "./panes.ts";

function box(title: string, width: number, color: string = C.accent): Line {
  return [{ text: `── ${title} `, bold: true, color }, { text: "─".repeat(Math.max(0, width - stringWidth(title) - 4)), dim: true }];
}

function goalView(views: GoalView[], width: number, side: "before" | "after", emptyText: string, shared: Set<string>): Line[] {
  if (views.length === 0) return [plain(`  ${emptyText}`, { color: "green", bold: true })];
  const out: Line[] = [];
  views.forEach((v, i) => {
    if (views.length > 1) out.push(plain(`  ゴール ${i + 1}/${views.length}`, { dim: true }));
    for (const h of v.hyps) {
      // 前後で共通の仮定は上にまとめて出したので、ここでは省く
      if (shared.has(`${h.hyp.name}:${h.hyp.type}`)) continue;
      const isNew = h.mark === "new";
      out.push(...wrapSegs([{ text: isNew ? "+ " : "  ", color: "green", bold: true }, { text: h.hyp.name, bold: true, dim: h.hyp.inaccessible, color: isNew ? "green" : undefined }, { text: " : " }, { text: h.hyp.type, color: isNew ? "green" : undefined }], width, "      "));
      out.push(...wrapSegs([{ text: "    （", dim: true }, { text: readHyp(h.hyp.name, h.hyp.type), dim: true }, { text: isNew ? "。この一手で使えるようになった）" : "）", dim: true }], width, "     "));
    }
    const target: Seg =
      side === "before" && v.mark === "gone"
        ? { text: v.goal.target, color: "red", strike: true }
        : side === "after" && v.mark === "new"
          ? { text: v.goal.target, color: "green", bold: true }
          : { text: v.goal.target, bold: true };
    out.push(...wrapSegs([{ text: "  ⊢ ", color: C.hl, bold: true }, target], width, "    "));
    out.push(...wrapSegs([{ text: "    読み：", color: C.accent }, { text: readTarget(v.goal.target), bold: side === "after" && v.mark === "new" }], width, "          "));
    if (/x_\d|✝/.test(v.goal.target)) out.push(plain("    （x_1 などは Lean が自動で付けた名前）", { dim: true }));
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

/** 定理の証明全体を、いまの手を中心に出す（長ければ窓にする） */
function leanBlock(lesson: Lesson, state: ViewState, width: number, maxLines: number): Line[] {
  const step = lesson.steps[state.stepIndex]!;
  const src = lesson.proof.source.split("\n");
  const r = step.proof.range;
  const same = lesson.steps.filter((s) => s.proof.decl === step.proof.decl);
  const first = Math.min(...same.map((s) => s.proof.range.start.line));
  const last = Math.max(...same.map((s) => s.proof.range.end.line));
  // 宣言の頭（theorem / example の行から := by まで）
  let head = first - 1;
  while (head > 1 && !/^\s*(theorem|lemma|example)\b/.test(src[head - 1] ?? "")) head--;
  // 印だけの行は隠す。「· -- @step …」の「·」は、次の行の頭に付けて「· intro h」の形で見せる
  const shown: number[] = [];
  const display = new Map<number, string>();
  let bullet: string | null = null;
  for (let ln = head; ln <= last; ln++) {
    const raw = src[ln - 1] ?? "";
    const b = /^(\s*)·\s*--/.exec(raw);
    if (b) {
      bullet = b[1]!;
      continue;
    }
    if (isMarkerOrCommentLine(raw) || raw.trim() === "") continue;
    shown.push(ln);
    display.set(ln, bullet !== null ? `${bullet}· ${raw.trimStart()}` : raw);
    bullet = null;
  }
  // 長ければ、いまの手が真ん中に来る窓にする（頭の行は残す）
  let rows = shown;
  if (shown.length > maxLines) {
    const headRows = shown.filter((ln) => ln < first);
    const body = shown.filter((ln) => ln >= first);
    const at = Math.max(0, body.findIndex((ln) => ln >= r.start.line));
    const room = Math.max(3, maxLines - headRows.length - 1);
    const from = Math.max(0, Math.min(at - Math.floor(room / 3), body.length - room));
    rows = [...headRows, ...body.slice(from, from + room)];
  }
  const out: Line[] = [];
  let prev = -1;
  for (const ln of rows) {
    // 窓で省いた行があるところに ⋮（隠した印の行だけなら詰める）
    if (prev >= 0 && shown.indexOf(ln) - shown.indexOf(prev) > 1) out.push(plain("        ⋮", { dim: true }));
    prev = ln;
    const text = (display.get(ln) ?? src[ln - 1] ?? "").replace(/\s*--\s*@step\s+\S+/, "");
    const mode = r.start.line <= ln && ln <= r.end.line ? "current" : ln < r.start.line ? "done" : "future";
    const gutter: Seg[] = [
      { text: mode === "current" ? "▶" : " ", color: C.hl, bold: true },
      { text: `${String(ln).padStart(3)} `, color: mode === "current" ? C.hl : undefined, dim: mode !== "current" },
    ];
    out.push(...wrapSegs([...gutter, ...leanSegs(text, mode)], width, "      "));
    // いまの手の最後の行の下に、読み下しと、タクティク・補題の意味
    if (mode === "current" && ln === Math.max(...rows.filter((x) => x <= r.end.line))) {
      if (step.content.syntax) out.push(...wrapSegs([{ text: "      ┃ 読み方 ", color: C.hl, bold: true }, ...inline(step.content.syntax, width - 14)], width, "      ┃ "));
      const code = src.slice(r.start.line - 1, r.end.line).join("\n");
      for (const g of glossForCode(code)) {
        out.push(...wrapSegs([{ text: "      ┃ " , color: C.hl }, { text: g.term, color: g.kind === "tactic" ? "cyan" : "blue", bold: true }, { text: `  ${g.meaning}`, dim: false }], width, "      ┃   "));
      }
    }
  }
  return out;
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

/** 対訳の表：一手ごとに「左に Lean・右に紙の証明」。いまの手を中心に、入りきらなければ前後を省く */
function bilingualBlock(lesson: Lesson, state: ViewState, width: number, maxLines: number): Line[] {
  const step = lesson.steps[state.stepIndex]!;
  const src = lesson.proof.source.split("\n");
  const same = lesson.steps.filter((s) => s.proof.decl === step.proof.decl);
  const pg = pageOf(lesson, state.stepIndex);
  const leftW = Math.max(28, Math.floor(width * 0.44));
  const rightW = width - leftW - 3;
  // 定理の頭：左に theorem … := by、右に定理の主張
  const first = Math.min(...same.map((s) => s.proof.range.start.line));
  let head = first - 1;
  while (head > 1 && !/^\s*(theorem|lemma|example)\b/.test(src[head - 1] ?? "")) head--;
  const headCode = stepCodeLines(src, head, first - 1).map((t) => t.replace(/\s*--\s*@step\s+\S+/, ""));
  const headLeft = headCode.flatMap((t) => wrapSegs([{ text: "     " }, ...leanSegs(t, "done")], leftW, "       "));
  const headRight = wrapSegs([{ text: "定理  ", bold: true, color: C.accent }, ...inline(`${step.part.statement.ja}`, rightW - 6)], rightW, "      ");
  // 二つの列を縦線で区切って並べる（いまの手は左端に黄色い太線）
  const joinCols = (left: Line[], right: Line[], mark: boolean, action?: string): Line[] => {
    const n = Math.max(left.length, right.length);
    const out: Line[] = [];
    for (let i = 0; i < n; i++) {
      const l = clipLine(left[i] ?? [], leftW - 1);
      const pad = Math.max(0, leftW - 1 - l.reduce((a, x) => a + stringWidth(x.text), 0));
      out.push([{ text: mark ? "┃" : " ", color: C.hl, bold: true, ...(action ? { action } : {}) }, ...l, { text: " ".repeat(pad) }, { text: " │ ", dim: true }, ...(right[i] ?? [])]);
    }
    return out;
  };
  const blocks: { rows: Line[]; index: number }[] = same.map((s) => {
    const mode = s.index === step.index ? "current" : s.index < step.index ? "done" : "future";
    // 手の印が「· -- @step」の行（範囲の 1 行前）にあるときは、その「·」も付ける
    const start = /^\s*·\s*--/.test(src[s.proof.range.start.line - 2] ?? "") ? s.proof.range.start.line - 1 : s.proof.range.start.line;
    const code = stepCodeLines(src, start, s.proof.range.end.line).map((t) => t.replace(/\s*--\s*@step\s+\S+/, ""));
    const left = code.flatMap((t, i) =>
      wrapSegs(
        [{ text: `${i === 0 ? String(s.index - pg.first + 1).padStart(2) : "  "} `, color: mode === "current" ? C.hl : undefined, bold: mode === "current", dim: mode !== "current" }, ...leanSegs(t, mode)],
        leftW - 1,
        "      ",
      ),
    );
    const base: Omit<Seg, "text"> = mode === "future" ? { dim: true } : {};
    const right = [
      ...wrapSegs([{ text: s.content.title, bold: true, color: mode === "current" ? C.hl : mode === "done" ? undefined : undefined, dim: mode === "future" }], rightW, ""),
      ...wrapSegs([...inline(s.content.text || "", rightW, base)], rightW, ""),
    ];
    const rows = joinCols(left, right, mode === "current", `step:${s.index}`);
    return { rows: [...rows, [{ text: " " }, { text: "─".repeat(leftW - 1), dim: true }, { text: "─┼─", dim: true }, { text: "─".repeat(Math.max(0, rightW)), dim: true }]], index: s.index };
  });
  // 入りきらなければ、いまの手を中心に前後を省く
  const total = (bs: typeof blocks) => bs.reduce((a, b) => a + b.rows.length, 0);
  let lo = blocks.findIndex((b) => b.index === step.index);
  let hi = lo;
  const budget = maxLines - headLeft.length - 4;
  while (true) {
    const canLo = lo > 0 && total(blocks.slice(lo - 1, hi + 1)) <= budget;
    const canHi = hi < blocks.length - 1 && total(blocks.slice(lo, hi + 2)) <= budget;
    if (!canLo && !canHi) break;
    if (canHi && (hi - (blocks.findIndex((b) => b.index === step.index)) <= (blocks.findIndex((b) => b.index === step.index)) - lo || !canLo)) hi++;
    else lo--;
  }
  const out: Line[] = [
    [{ text: " " }, { text: "Lean".padEnd(leftW - 1), bold: true, color: C.accent }, { text: " │ ", dim: true }, { text: "紙の証明（省略しない）", bold: true, color: C.accent }],
    [{ text: " " }, { text: "─".repeat(leftW - 1), dim: true }, { text: "─┼─", dim: true }, { text: "─".repeat(Math.max(0, rightW)), dim: true }],
    ...joinCols(headLeft, headRight, false),
    [{ text: " " }, { text: "─".repeat(leftW - 1), dim: true }, { text: "─┼─", dim: true }, { text: "─".repeat(Math.max(0, rightW)), dim: true }],
  ];
  if (lo > 0) out.push(plain(`      ⋮（前の ${lo} 手）`, { dim: true }));
  blocks.slice(lo, hi + 1).forEach((b) => out.push(...b.rows));
  if (hi < blocks.length - 1) out.push(plain(`      ⋮（このあと ${blocks.length - 1 - hi} 手）`, { dim: true }));
  // この定理の最後の手なら、次の定理のページがあることを示す
  if (state.stepIndex === pg.last && pg.page < pg.pages - 1) {
    out.push(plain(`      この定理はここまで。→ か Ctrl+F で次のページ（${pageLabel(lesson, pg.last + 1)}）へ`, { color: C.hl }));
  }
  return out;
}

export function stageLines(lesson: Lesson, state: ViewState, width: number, height: number): Line[] {
  const step = lesson.steps[state.stepIndex]!;
  const lines: Line[] = [];
  const diff = diffGoals(step.proof.goalsBefore, step.proof.goalsAfter);

  // 題名
  const pg = pageOf(lesson, state.stepIndex);
  lines.push([
    { text: pageLabel(lesson, state.stepIndex), color: C.accent, bold: true },
    { text: "   " },
    { text: `一手 ${pg.inPage + 1}/${pg.count}  `, color: C.hl, bold: true },
    { text: step.content.title, bold: true },
  ]);
  lines.push([]);

  // 対訳：左に Lean、右にその手の紙の証明（省略しない文）。一手ごとに高さをそろえる
  lines.push(box(`対訳　Lean（${lesson.generated ? "AI の例" : lesson.content.leanFile.split("/").pop()}） ⇄ 紙の証明${lesson.generated ? "（AI の説明・未検証）" : ""}`, width));
  lines.push(...bilingualBlock(lesson, state, width, Math.max(10, Math.floor(height * 0.55))));
  return [...lines, ...stepStateLines(lesson, state, width, height - lines.length)];
}

/** 一手の前後の状態の全部（仮定・ゴールの差分、Lean の言葉、読み方、出てくる定義、何が変わったか・なぜ、図） */
export function stepStateLines(lesson: Lesson, state: ViewState, width: number, height: number): Line[] {
  const step = lesson.steps[state.stepIndex]!;
  const lines: Line[] = [];
  const diff = diffGoals(step.proof.goalsBefore, step.proof.goalsAfter);
  // 前後の状態の差分
  lines.push([...box("この一手で、示すことがどう変わったか（Lean の出力）", Math.min(width, 56)), { text: `  ${diff.summary}`, color: C.hl, bold: true }]);
  lines.push([]);
  lines.push(...wrapSegs([{ text: "  ⊢ の右が「いま示すこと（ゴール）」、その上に並ぶ「名前 : 内容」が「使ってよい仮定」。赤の取り消し線はこの一手で消えた（示し終えた・言い換えた）もの、緑は新しく出たもの。", dim: true }], width, "  "));
  lines.push([]);
  const last = lesson.steps.filter((s) => s.proof.decl === step.proof.decl).at(-1);
  const closed = last?.stepId === step.stepId ? "証明が完了した" : "この枝は閉じた";
  // 前の最初のゴールの仮定のうち、後のどのゴールにも同じものがあるものは「共通の仮定」として一度だけ出す
  const key = (h: { name: string; type: string }) => `${h.name}:${h.type}`;
  const firstBefore = diff.before[0]?.goal.hyps ?? [];
  const sharedHyps = firstBefore.filter((h) => diff.after.length > 0 && diff.after.every((a) => a.goal.hyps.some((x) => key(x) === key(h))));
  const shared = new Set(sharedHyps.map(key));
  if (sharedHyps.length > 0) {
    lines.push(plain("  使ってよい仮定（この一手の前後で同じ）", { bold: true, color: C.accent }));
    for (const h of sharedHyps) {
      lines.push(...wrapSegs([{ text: "    " }, { text: h.name, bold: true, dim: isAutoName(h.name) }, { text: " : " }, { text: h.type }, { text: `   ${readHyp(h.name, h.type)}`, dim: true }], width, "        "));
    }
    lines.push([]);
  }
  if (width >= 80) {
    const colW = Math.floor((width - 3) / 2);
    const left = [plain("  この一手の前に示すこと", { bold: true, color: C.accent }), ...goalView(diff.before, colW, "before", "ゴールなし", shared)];
    const right = [plain("  この一手の後に示すこと", { bold: true, color: C.accent }), ...goalView(diff.after, colW, "after", closed, shared)];
    lines.push(...sideBySide(left, right, colW, 3));
  } else {
    lines.push(plain("  この一手の前に示すこと", { bold: true, color: C.accent }), ...goalView(diff.before, width, "before", "ゴールなし", shared));
    lines.push(plain("  この一手の後に示すこと", { bold: true, color: C.accent }), ...goalView(diff.after, width, "after", closed, shared));
  }

  // いまの手で使ったタクティク・補題の意味と、読み方・この手の数式（まとまりごとに空行を入れて読みやすく）
  const src0 = lesson.proof.source.split("\n");
  const code0 = src0.slice(step.proof.range.start.line - 1, step.proof.range.end.line).join("\n");
  lines.push([]);
  const glosses = glossForCode(code0);
  if (glosses.length > 0) {
    lines.push(plain("  この手で使っている Lean の言葉", { bold: true, color: C.accent }));
    for (const g of glosses) {
      lines.push(...wrapSegs([{ text: "    " }, { text: g.term, color: g.kind === "tactic" ? "cyan" : "blue", bold: true }, { text: "   " }, { text: g.meaning }], width, "        "));
    }
    lines.push([]);
  }
  if (step.content.syntax) {
    lines.push(plain("  読み方", { bold: true, color: C.accent }));
    lines.push(...wrapSegs([{ text: "    " }, ...inline(step.content.syntax, width - 6)], width, "    "));
    lines.push([]);
  }
  if (step.tex.length > 0) {
    for (const t of step.tex) lines.push(...displayMath(t.tex, state, width));
    lines.push([]);
  }
  // この手に出てくる定義（紙の定義。辞書にあるものだけ。前後の状態のあとに）
  const goalsText = [...step.proof.goalsBefore, ...step.proof.goalsAfter].map((g) => g.pp).join("\n");
  const defs = definitionsIn(`${code0}\n${goalsText}`).slice(0, 3);
  if (defs.length > 0) {
    lines.push(plain("  この手に出てくる定義", { bold: true, color: C.accent }));
    for (const d of defs) {
      lines.push(...wrapSegs([{ text: "    " }, { text: d.title, bold: true }, { text: `   （Lean：${d.lean.filter((x) => /[A-Za-z]/.test(x)).join("・") || d.lean[0]}）`, dim: true }], width, "      "));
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
  field("何が変わったか", step.content.changed);
  field(lesson.generated ? "なぜ（AI）" : "なぜ正当か", step.content.why);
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

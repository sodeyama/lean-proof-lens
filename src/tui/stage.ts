/**
 * ステージ（学習画面の左 2/3）。「いま話している一手」だけを大きく見せる。
 *   紙の証明（組版した数式と一文）→ Lean の該当行（光る）→ 前後の状態の差分（消えた・出たゴール、増えた仮定に色）
 * 解説の道のりが開いていれば、その段の場面（tourLines）を、自分で書いているときは練習の画面を出す（App が選ぶ）。
 */
import { diffGoals, type GoalView } from "../core/goalDiff.ts";
import { glossForCode, isMarkerOrCommentLine, tokenizeLean, type TokenKind } from "../core/leanGloss.ts";
import type { ViewState } from "../core/state.ts";
import type { Lesson } from "../core/types.ts";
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
    }
    const target: Seg =
      side === "before" && v.mark === "gone"
        ? { text: v.goal.target, color: "red", strike: true }
        : side === "after" && v.mark === "new"
          ? { text: v.goal.target, color: "green", bold: true }
          : { text: v.goal.target, bold: true };
    out.push(...wrapSegs([{ text: "  ⊢ ", color: C.hl, bold: true }, target], width, "    "));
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

export function stageLines(lesson: Lesson, state: ViewState, width: number, height: number): Line[] {
  const step = lesson.steps[state.stepIndex]!;
  const lines: Line[] = [];
  const diff = diffGoals(step.proof.goalsBefore, step.proof.goalsAfter);

  // 題名
  lines.push([
    { text: `一手 ${step.index + 1}/${lesson.steps.length}  `, color: C.hl, bold: true },
    { text: step.content.title, bold: true },
    ...(lesson.content.parts.length > 1 ? [{ text: `   ◆ ${step.part.title}`, dim: true }] : []),
  ]);
  lines.push([]);

  // 紙の証明
  lines.push(box(lesson.generated ? "紙の証明（AI の説明・未検証）" : "紙の証明", width));
  for (const t of step.tex) lines.push(...displayMath(t.tex, state, width));
  if (step.content.text) lines.push(...wrapSegs([{ text: "  " }, ...inline(step.content.text, width - 2)], width, "  "));
  lines.push([]);

  // Lean：定理の証明全体（印の行は隠す）。済んだ手は普通、いまの手は光らせ、この先は薄く。下に読み下し
  lines.push(box(`Lean（${lesson.generated ? "AI の例" : lesson.content.leanFile.split("/").pop()}）`, width));
  lines.push(...leanBlock(lesson, state, width, Math.max(8, Math.floor(height * 0.4))));
  lines.push([]);

  // 前後の状態の差分
  lines.push([...box("前 → 後（Lean の出力）", Math.min(width, 30)), { text: `  ${diff.summary}`, color: C.hl, bold: true }]);
  const last = lesson.steps.filter((s) => s.proof.decl === step.proof.decl).at(-1);
  const closed = last?.stepId === step.stepId ? "証明が完了した" : "この枝は閉じた";
  // 前の最初のゴールの仮定のうち、後のどのゴールにも同じものがあるものは「共通の仮定」として一度だけ出す
  const key = (h: { name: string; type: string }) => `${h.name}:${h.type}`;
  const firstBefore = diff.before[0]?.goal.hyps ?? [];
  const sharedHyps = firstBefore.filter((h) => diff.after.length > 0 && diff.after.every((a) => a.goal.hyps.some((x) => key(x) === key(h))));
  const shared = new Set(sharedHyps.map(key));
  if (sharedHyps.length > 0) {
    const segs: Seg[] = [{ text: "  仮定  ", dim: true }];
    sharedHyps.forEach((h, i) => segs.push({ text: `${i ? "  ·  " : ""}${h.name} : ${h.type}`, dim: h.inaccessible }));
    lines.push(...wrapSegs(segs, width, "        "));
  }
  if (width >= 80) {
    const colW = Math.floor((width - 3) / 2);
    const left = [plain("  前", { dim: true }), ...goalView(diff.before, colW, "before", "ゴールなし", shared)];
    const right = [plain("  後", { dim: true }), ...goalView(diff.after, colW, "after", closed, shared)];
    lines.push(...sideBySide(left, right, colW, 3));
  } else {
    lines.push(plain("  前", { dim: true }), ...goalView(diff.before, width, "before", "ゴールなし", shared));
    lines.push(plain("  後", { dim: true }), ...goalView(diff.after, width, "after", closed, shared));
  }

  // 何が変わったか・なぜ（短く）
  const notes: Line[] = [[]];
  const field = (name: string, text: string) => {
    if (text) notes.push(...wrapSegs([{ text: `${name}  `, bold: true, color: C.accent }, ...inline(text, width - 4)], width, "    "));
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

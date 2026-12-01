/**
 * ステージ（学習画面の左 2/3）。「いま話している一手」だけを大きく見せる。
 *   紙の証明（組版した数式と一文）→ Lean の該当行（光る）→ 前後の状態の差分（消えた・出たゴール、増えた仮定に色）
 * 解説の道のりが開いていれば、その段の場面（tourLines）を、自分で書いているときは練習の画面を出す（App が選ぶ）。
 */
import { diffGoals, type GoalView } from "../core/goalDiff.ts";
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

  // Lean の該当行（前後 2 行の文脈つき）
  const src = lesson.proof.source.split("\n");
  const r = step.proof.range;
  lines.push(box(`Lean（${lesson.generated ? "AI の例" : lesson.content.leanFile.split("/").pop()}）`, width));
  const from = Math.max(1, r.start.line - 2);
  const to = Math.min(src.length, r.end.line + 2);
  for (let ln = from; ln <= to; ln++) {
    const raw = src[ln - 1] ?? "";
    const marker = /--\s*@step/.test(raw);
    const text = marker ? raw.replace(/--\s*@step\s+(\S+)/, "-- ($1)") : raw;
    const on = r.start.line <= ln && ln <= r.end.line;
    const cursor = state.leanLine === ln;
    const segs: Seg[] = [
      { text: cursor ? "›" : on ? "▶" : " ", color: C.hl, bold: true },
      { text: `${String(ln).padStart(3)} `, dim: !on },
      on ? { text: text || " ", color: "black", bg: C.hl, bold: true } : { text, dim: true },
    ];
    lines.push(...(on ? wrapSegs(segs, width, "     ") : [clipLine(segs, width)]));
  }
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

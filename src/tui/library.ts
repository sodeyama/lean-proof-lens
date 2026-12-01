/**
 * 教材ページ（ライブラリ）。左にコースごとの教材と進み具合、右に選んだ教材の紹介。
 * Enter で開く。Tab で学習画面との間を行き来する。
 */
import type { Lesson } from "../core/types.ts";
import { clipLine, plain, sideBySide, wrapSegs, type Line, type Seg } from "./lines.tsx";
import { texToUnicode } from "../core/tex.ts";
import { inlineMathSeg } from "./math.ts";
import { C } from "./panes.ts";

export interface LessonProgressView {
  visited: string[];
  checks: number;
  lastStepId: string | null;
}

const GENERATED_COURSE = "チャットから作った教材";

export function courseOf(l: Lesson): string {
  return l.generated ? GENERATED_COURSE : l.content.course ?? "その他";
}

/** コースの順（教材の order の最小で並べ、チャットから作った教材は最後） */
export function libraryOrder(lessons: Lesson[]): number[] {
  const idx = lessons.map((_, i) => i);
  const courseMin = new Map<string, number>();
  for (const l of lessons) {
    const c = courseOf(l);
    courseMin.set(c, Math.min(courseMin.get(c) ?? Infinity, l.generated ? 1e9 : l.content.order));
  }
  return idx.sort((a, b) => {
    const la = lessons[a]!;
    const lb = lessons[b]!;
    const ca = courseMin.get(courseOf(la))!;
    const cb = courseMin.get(courseOf(lb))!;
    return ca - cb || (la.generated ? 1e9 + a : la.content.order) - (lb.generated ? 1e9 + b : lb.content.order);
  });
}

function bar(ratio: number, width = 10): Seg[] {
  const n = Math.round(Math.max(0, Math.min(1, ratio)) * width);
  return [
    { text: "█".repeat(n), color: "green" },
    { text: "░".repeat(width - n), dim: true },
  ];
}

export function libraryLines(
  lessons: Lesson[],
  selected: number,
  progress: Record<string, LessonProgressView | undefined>,
  width: number,
  height: number,
): Line[] {
  const order = libraryOrder(lessons);
  const leftW = Math.max(36, Math.floor(width * 0.42));
  const rightW = width - leftW - 3;

  // 次に読むとよい教材：途中のもの、なければまだ開いていない最初のもの
  const ratio = (l: Lesson) => (progress[l.content.id]?.visited.length ?? 0) / Math.max(1, l.steps.length);
  const next = order.find((i) => ratio(lessons[i]!) > 0 && ratio(lessons[i]!) < 1) ?? order.find((i) => ratio(lessons[i]!) === 0);

  const left: Line[] = [];
  let course = "";
  for (const i of order) {
    const l = lessons[i]!;
    const c = courseOf(l);
    if (c !== course) {
      if (course) left.push([]);
      left.push([{ text: c, bold: true, color: C.accent }]);
      course = c;
    }
    const r = ratio(l);
    const mark: Seg = r >= 1 ? { text: "✓ ", color: "green", bold: true } : r > 0 ? { text: "▶ ", color: C.hl, bold: true } : { text: "○ ", dim: true };
    const sel = i === selected;
    const title = l.content.title.replace(/^入口：|^位相：|^統計：/, "");
    const row: Line = [
      { text: sel ? "› " : "  ", color: C.accent, bold: true },
      mark,
      { text: title, bold: sel, inverse: sel },
      ...(l.generated ? [{ text: " AI 作", color: C.ai }] : []),
      ...(i === next ? [{ text: " ← 次はこれ", color: C.hl }] : []),
    ];
    left.push(clipLine([...row, { text: "  " }, ...bar(r, 8)], leftW));
  }

  // 右：選んだ教材の紹介
  const l = lessons[selected]!;
  const p = progress[l.content.id];
  const right: Line[] = [];
  right.push([
    { text: l.content.title, bold: true },
    { text: "  " },
    l.proof.report.verified ? { text: " Lean 検証済み ", color: "black", bg: "green" } : { text: " Lean 未通過 ", color: "white", bg: "red" },
    ...(l.generated ? [{ text: " 説明は AI・未検証 ", color: "black", bg: "yellow" }] : []),
  ]);
  right.push([]);
  for (const part of l.content.parts) {
    const img = inlineMathSeg(part.statement.tex, {}, rightW - 4);
    right.push(img ? [{ text: "  " }, img] : plain(`  ${texToUnicode(part.statement.tex)}`, { color: C.math, bold: true }));
    right.push(...wrapSegs([{ text: "  " }, { text: part.statement.ja, dim: true }], rightW, "  "));
  }
  right.push([]);
  if (l.content.learn?.length) {
    right.push(plain("学ぶこと", { bold: true, color: C.accent }));
    for (const x of l.content.learn) right.push(...wrapSegs([{ text: "  ・" }, { text: x }], rightW, "    "));
  }
  const pre = (l.content.prerequisites ?? []).map((id) => lessons.find((x) => x.content.id === id)?.content.title ?? id);
  if (pre.length) right.push(...wrapSegs([{ text: "前提  ", bold: true, color: C.accent }, { text: pre.join("、") }], rightW, "      "));
  right.push(...wrapSegs([{ text: "分量  ", bold: true, color: C.accent }, { text: `${l.steps.length} 手${l.content.minutes ? `・約 ${l.content.minutes} 分` : ""}` }], rightW, "      "));
  right.push([
    { text: "記録  ", bold: true, color: C.accent },
    { text: p ? `${p.visited.length}/${l.steps.length} 手を読んだ・確認の質問に ${p.checks} 回答えた` : "まだ開いていない" },
  ]);
  right.push([]);
  right.push(plain("流れ：紙で読む → 確認の質問 → 自分で書く（Lean が判定）", { dim: true }));
  right.push([]);
  right.push(plain(`Enter ${p?.lastStepId ? "続きから開く" : "開く"}　↑↓ 選ぶ　Tab 学習画面へ`, { color: C.hl }));
  right.push(plain("「〇〇の教材を作って」と話す・打つと、新しい教材を作れる", { dim: true }));

  const head: Line[] = [[{ text: "教材", bold: true, color: C.accent }, { text: `  ${lessons.length} 本`, dim: true }], [{ text: "─".repeat(width), dim: true }]];
  return [...head, ...sideBySide(left, right, leftW, 3)].slice(0, height);
}

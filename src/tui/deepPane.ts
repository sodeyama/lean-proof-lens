/**
 * 深掘り（Ctrl+K）：いまの手に出てくる定義・定理・タクティクを一覧し、選んだものを詳しく見せる。
 * - 定義：紙の定義（定義の辞書）
 * - 定理・定義の名前：Lean での主張（常駐の Lean に #check で問い合わせた結果）と、短い意味
 * - その定理を証明している教材があれば、Enter でそこへ移る
 */
import { definitionsIn, type Definition } from "../core/definitions.ts";
import { glossForCode, LEMMA_GLOSS, TACTIC_GLOSS } from "../core/leanGloss.ts";
import { readTarget } from "../core/leanReading.ts";
import type { Lesson } from "../core/types.ts";
import { plain, wrapSegs, type Line } from "./lines.tsx";
import { C, displayMath, inline } from "./panes.ts";
import type { ViewState } from "../core/state.ts";

export type DeepItem =
  | { kind: "definition"; def: Definition }
  | { kind: "name"; name: string; meaning: string | null; lessonIndex: number | null }
  | { kind: "tactic"; name: string; meaning: string };

/** いまの手の深掘りの項目 */
export function deepItems(lessons: Lesson[], lesson: Lesson, stepIndex: number): DeepItem[] {
  const step = lesson.steps[stepIndex]!;
  const src = lesson.proof.source.split("\n");
  const code = src.slice(step.proof.range.start.line - 1, step.proof.range.end.line).join("\n").replace(/--.*$/gm, "");
  const goals = [...step.proof.goalsBefore, ...step.proof.goalsAfter].map((g) => g.pp).join("\n");
  const items: DeepItem[] = [];
  for (const d of definitionsIn(`${code}\n${goals}`)) items.push({ kind: "definition", def: d });
  // 名前：タクティクの次の語から、定理・定義らしい名前（ドットを含むか、_ を含む小文字）を拾う
  const seen = new Set<string>();
  for (const g of glossForCode(code)) if (g.kind === "tactic" && !seen.has(g.term)) (seen.add(g.term), items.push({ kind: "tactic", name: g.term, meaning: g.meaning }));
  for (const m of code.matchAll(/[A-Za-z_][A-Za-z0-9_'.]*/g)) {
    const w = m[0].replace(/\.(mp|mpr|1|2)$/, "");
    if (seen.has(w) || TACTIC_GLOSS[w] || !/[._]/.test(w) || /^h[A-Za-z0-9]*\./.test(w)) continue;
    if (/^[a-z]$|^(at|with|only)$/.test(w)) continue;
    seen.add(w);
    const short = w.split(".").pop()!;
    const lessonIndex = lessons.findIndex((l) => l.proof.declarations.some((d) => d.name === w || d.name.endsWith(`.${w}`) || d.name.endsWith(`.${short}'`)));
    const key = Object.keys(LEMMA_GLOSS).find((k) => k === w || w.endsWith(`.${k}`) || k.endsWith(`.${short}`) || k === short);
    items.push({ kind: "name", name: w, meaning: key ? LEMMA_GLOSS[key]! : null, lessonIndex: lessonIndex >= 0 ? lessonIndex : null });
  }
  return items;
}

export function deepLines(
  lessons: Lesson[],
  items: DeepItem[],
  selected: number,
  lookups: Record<string, string | undefined>,
  state: ViewState,
  width: number,
): Line[] {
  const lines: Line[] = [];
  lines.push([{ text: "── 深掘り（Ctrl+K で閉じる・↑↓ で選ぶ）", bold: true, color: C.accent }]);
  lines.push(...wrapSegs([{ text: "  この一手に出てくる定義・定理・タクティク。定理を証明している教材があれば Enter でそこへ移る。", dim: true }], width, "  "));
  lines.push([]);
  if (items.length === 0) return [...lines, plain("  （この一手には、深掘りする名前がありません）", { dim: true })];
  items.forEach((it, i) => {
    const sel = i === selected;
    const label = it.kind === "definition" ? `定義  ${it.def.title}` : it.kind === "tactic" ? `タクティク  ${it.name}` : `名前  ${it.name}`;
    lines.push([{ text: sel ? "› " : "  ", color: C.accent, bold: true, action: `deep:${i}` }, { text: label, inverse: sel, bold: sel }, ...(it.kind === "name" && it.lessonIndex !== null ? [{ text: "  → 教材あり", color: "green" }] : [])]);
  });
  lines.push([]);
  const it = items[Math.min(selected, items.length - 1)]!;
  lines.push([{ text: "─".repeat(Math.min(width, 60)), dim: true }]);
  if (it.kind === "definition") {
    lines.push([{ text: `定義：${it.def.title}`, bold: true, color: C.hl }, { text: `   Lean：${it.def.lean.join("・")}`, dim: true }]);
    lines.push(...wrapSegs([{ text: "  " }, ...inline(it.def.paper, width - 2)], width, "  "));
  } else if (it.kind === "tactic") {
    lines.push([{ text: `タクティク：${it.name}`, bold: true, color: C.hl }]);
    lines.push(...wrapSegs([{ text: `  ${it.meaning}` }], width, "  "));
  } else {
    lines.push([{ text: `名前：${it.name}`, bold: true, color: C.hl }]);
    if (it.meaning) lines.push(...wrapSegs([{ text: "  意味  ", color: C.accent, bold: true }, { text: it.meaning }], width, "        "));
    const look = lookups[it.name];
    if (look === undefined) lines.push(plain("  主張  Lean に問い合わせています…（Lean の準備ができていれば数秒）", { dim: true }));
    else {
      lines.push(...wrapSegs([{ text: "  主張（Lean の #check）  ", color: C.accent, bold: true }, { text: look }], width, "        "));
      const stmt = /:\s*(.+)$/s.exec(look.replace(/\n\s*/g, " "))?.[1];
      if (stmt) lines.push(...wrapSegs([{ text: "  読み  ", color: C.accent }, { text: readTarget(stmt.replace(/^∀ \{[^}]*\}\s*/, "")) , dim: true }], width, "        "));
    }
    if (it.lessonIndex !== null) {
      const l = lessons[it.lessonIndex]!;
      lines.push(...wrapSegs([{ text: "  Enter で教材「", color: "green" }, { text: l.content.title, color: "green", bold: true }, { text: "」へ（この定理を一手ずつ証明している）", color: "green" }], width, "    "));
      for (const p of l.content.parts) lines.push(...displayMath(p.statement.tex, state, width));
    }
  }
  return lines;
}

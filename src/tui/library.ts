/**
 * 教材ページ（ライブラリ）。左にコースごとの教材と進み具合、右に選んだ教材の紹介。
 * Enter で開く。Tab で学習画面との間を行き来する。
 */
import { curriculumRows, type Curriculum, type PlannedLesson } from "../core/curriculum.ts";
import { DEFINITIONS } from "../core/definitions.ts";
import { definitionsForLesson } from "./definitionPage.ts";
import type { Lesson } from "../core/types.ts";
import { pageDecls } from "../core/lesson.ts";
import { clipLine, plain, sideBySide, wrapSegs, type Line, type Seg } from "./lines.tsx";
import { texToUnicode } from "../core/tex.ts";
import { inlineMathSeg } from "./math.ts";
import { C, inline } from "./panes.ts";

export interface LessonProgressView {
  visited: string[];
  checks: number;
  lastStepId: string | null;
}

const GENERATED_COURSE = "チャットから作った教材";

export function courseOf(l: Lesson): string {
  return l.generated ? GENERATED_COURSE : l.content.course ?? "その他";
}

/** 学問の分野（集合と位相・統計学・線形代数…）。チャットから作った教材は、その名の分野 */
export function fieldOf(l: Lesson): string {
  return l.generated ? GENERATED_COURSE : l.content.field ?? "その他";
}

/** 分野の順 → 分野の中のコースの順 → 教材の順（どれも教材の order の最小で並べ、チャットから作った教材は最後） */
export function libraryOrder(lessons: Lesson[]): number[] {
  const idx = lessons.map((_, i) => i);
  const ord = (l: Lesson) => (l.generated ? 1e9 : l.content.order);
  const fieldMin = new Map<string, number>();
  const courseMin = new Map<string, number>();
  for (const l of lessons) {
    fieldMin.set(fieldOf(l), Math.min(fieldMin.get(fieldOf(l)) ?? Infinity, ord(l)));
    const ck = `${fieldOf(l)}\u0000${courseOf(l)}`;
    courseMin.set(ck, Math.min(courseMin.get(ck) ?? Infinity, ord(l)));
  }
  return idx.sort((a, b) => {
    const la = lessons[a]!;
    const lb = lessons[b]!;
    return (
      fieldMin.get(fieldOf(la))! - fieldMin.get(fieldOf(lb))! ||
      courseMin.get(`${fieldOf(la)}\u0000${courseOf(la)}`)! - courseMin.get(`${fieldOf(lb)}\u0000${courseOf(lb)}`)! ||
      (la.generated ? 1e9 + a : la.content.order) - (lb.generated ? 1e9 + b : lb.content.order)
    );
  });
}

function bar(ratio: number, width = 10): Seg[] {
  const n = Math.round(Math.max(0, Math.min(1, ratio)) * width);
  return [
    { text: "█".repeat(n), color: "green" },
    { text: "░".repeat(width - n), dim: true },
  ];
}

export type LibraryRow =
  | { kind: "field"; text: string }
  | { kind: "course"; text: string }
  | { kind: "chapter"; text: string }
  | { kind: "section"; text: string }
  | { kind: "lesson"; key: string; lessonIndex: number; depth: number }
  | { kind: "plan"; key: string; plan: PlannedLesson; section: string }
  | { kind: "def"; key: string; defKey: string; title: string };

/** 教材ページの行（コースごとの教材、そのあとにカリキュラムの章・節の木）と、選べる行の key の並び */
export function libraryItems(lessons: Lesson[], curricula: Curriculum[]): { rows: LibraryRow[]; keys: string[] } {
  const rows: LibraryRow[] = [];
  for (const cur of curricula) {
    rows.push({ kind: "course", text: cur.title });
    let section = "";
    for (const r of curriculumRows(cur, lessons)) {
      if (r.kind === "chapter") rows.push(r);
      else if (r.kind === "section") {
        section = r.text;
        rows.push(r);
      } else if (r.kind === "lesson") rows.push({ ...r, key: `c:${r.key}`, depth: 1 });
      else rows.push({ ...r, section });
    }
  }
  let course = "";
  let field = "";
  for (const i of libraryOrder(lessons)) {
    const l = lessons[i]!;
    const c = courseOf(l);
    // カリキュラムのコースの教材と、予定の節から作った教材は、カリキュラムの木のほうに出す
    if (l.content.planId || curricula.some((x) => c.includes(x.title))) continue;
    const f = fieldOf(l);
    if (f !== field) {
      rows.push({ kind: "field", text: f });
      field = f;
      course = "";
    }
    if (c !== course) {
      if (c !== f) rows.push({ kind: "course", text: c }); // 分野と同じ名のコース（チャットから作った教材）は見出しを重ねない
      course = c;
    }
    rows.push({ kind: "lesson", key: `lesson:${l.content.id}`, lessonIndex: i, depth: 0 });
  }
  // 各教材のすぐ下に、その教材で使う定義を並べる（定義は教材とセットで読む）
  const withDefs: LibraryRow[] = [];
  for (const r of rows) {
    withDefs.push(r);
    if (r.kind !== "lesson") continue;
    for (const d of definitionsForLesson(lessons[r.lessonIndex]!)) {
      withDefs.push({ kind: "def", key: `def:${d.key}@${r.key}`, defKey: d.key, title: d.title });
    }
  }
  rows.splice(0, rows.length, ...withDefs);
  const keys = rows.flatMap((r) => (r.kind === "lesson" || r.kind === "plan" || r.kind === "def" ? [r.key] : []));
  return { rows, keys };
}

export function libraryLines(
  lessons: Lesson[],
  curricula: Curriculum[],
  selectedKey: string,
  progress: Record<string, LessonProgressView | undefined>,
  width: number,
  height: number,
): Line[] {
  const { rows, keys } = libraryItems(lessons, curricula);
  const leftW = Math.max(40, Math.floor(width * 0.46));
  const rightW = width - leftW - 3;
  const ratio = (l: Lesson) => (progress[l.content.id]?.visited.length ?? 0) / Math.max(1, l.steps.length);
  const lessonKeys = rows.flatMap((r) => (r.kind === "lesson" ? [r] : []));
  const next = (lessonKeys.find((r) => ratio(lessons[r.lessonIndex]!) > 0 && ratio(lessons[r.lessonIndex]!) < 1) ?? lessonKeys.find((r) => ratio(lessons[r.lessonIndex]!) === 0))?.key;

  const left: Line[] = [];
  let selRow = 0;
  for (const r of rows) {
    if (r.kind === "field") {
      // 分野（学問のカテゴリ）の見出し：色の札と罫線
      if (left.length) left.push([]);
      left.push(clipLine([{ text: ` ${r.text} `, bold: true, color: "black", bg: "#8fc1ff" }, { text: " " }, { text: "─".repeat(Math.max(0, leftW - r.text.length * 2 - 4)), dim: true }], leftW));
    } else if (r.kind === "course") {
      left.push([{ text: ` ${r.text}`, bold: true, color: C.accent }]);
    } else if (r.kind === "chapter") left.push([{ text: ` ${r.text}`, bold: true }]);
    else if (r.kind === "section") left.push([{ text: `   ${r.text}`, dim: true }]);
    else {
      const sel = r.key === selectedKey;
      if (sel) selRow = left.length;
      const indent = r.kind === "plan" || (r.kind === "lesson" && r.depth) ? "     " : "  ";
      if (r.kind === "def") {
        left.push(clipLine([{ text: sel ? "›" : " ", color: C.accent, bold: true, action: `lib:${r.key}` }, { text: r.key.includes("@c:") ? "          📖 " : "       📖 ", dim: true }, { text: r.title, inverse: sel, bold: sel, dim: !sel }], leftW));
        continue;
      }
      if (r.kind === "plan") {
        left.push(clipLine([{ text: sel ? "›" : " ", color: C.accent, bold: true, action: `lib:${r.key}` }, { text: `${indent}＋ ` , dim: true }, { text: r.plan.title, inverse: sel, dim: !sel }, { text: "（予定）", dim: true }], leftW));
        continue;
      }
      const l = lessons[r.lessonIndex]!;
      const rr = ratio(l);
      const mark: Seg = rr >= 1 ? { text: "✓ ", color: "green", bold: true } : rr > 0 ? { text: "▶ ", color: C.hl, bold: true } : { text: "○ ", dim: true };
      const title = l.content.title.replace(/^入口：|^位相：|^統計：|^集合と写像 \d：|^位相 \d：|^濃度：/, "");
      left.push(
        clipLine(
          [
            { text: sel ? "›" : " ", color: C.accent, bold: true, action: `lib:${r.key}` },
            { text: indent },
            mark,
            { text: title, bold: sel, inverse: sel },
            ...(l.generated ? [{ text: " AI 作", color: C.ai }] : []),
            ...(r.key === next ? [{ text: " ← 次はこれ", color: C.hl }] : []),
            { text: "  " },
            ...bar(rr, 6),
          ],
          leftW,
        ),
      );
    }
  }

  // 右：選んだ教材か予定の紹介
  const right: Line[] = [];
  const sel = rows.find((r) => (r.kind === "lesson" || r.kind === "plan" || r.kind === "def") && r.key === selectedKey);
  if (sel?.kind === "def") {
    const d = DEFINITIONS.find((x) => x.key === sel.defKey)!;
    right.push([{ text: `定義：${d.title}`, bold: true }]);
    right.push([]);
    right.push(...wrapSegs([...inline(d.paper, rightW)], rightW, ""));
    right.push([]);
    right.push(plain("Enter で、この定義を使う手を開いた形で教材を開く（噛み砕いた説明・例・反例・Lean の定義。Esc で閉じる）", { color: C.hl }));
    right.push(plain("（すぐ上の教材の中で使っている定義）", { dim: true }));
  } else if (sel?.kind === "plan") {
    right.push([{ text: sel.plan.title, bold: true }, { text: "  " }, { text: " まだ無い ", color: "black", bg: "yellow" }]);
    right.push(plain(sel.section, { dim: true }));
    right.push([]);
    right.push(...wrapSegs([{ text: "作る内容  ", bold: true, color: C.accent }, { text: sel.plan.topic }], rightW, "          "));
    right.push([]);
    right.push(...wrapSegs([{ text: "Enter でこの節の教材を作る。", color: C.hl, bold: true }, { text: "チューター（claude / codex）が案を作り、常駐の Lean で検証し、受理されたものだけをこの節に入れる（数分）。紙の証明は省略せずに書かせる。説明は AI の提案で未検証、ゴールは Lean の出力。" }], rightW, ""));
  } else if (sel?.kind === "lesson") {
    right.push(...lessonCard(lessons, sel.lessonIndex, progress, rightW));
  }

  const planCount = rows.filter((r) => r.kind === "plan").length;
  const head: Line[] = [[{ text: "教材", bold: true, color: C.accent }, { text: `  ${lessons.length} 本・予定 ${planCount} 節（各教材の下の 📖 は、その教材で使う定義）`, dim: true }], [{ text: "─".repeat(width), dim: true }]];
  // 選んだ行が見えるように、左の列を必要ならずらす
  const room = height - head.length;
  const top = Math.max(0, Math.min(selRow - Math.floor(room / 2), left.length - room));
  return [...head, ...sideBySide(left.slice(top, top + room), right, leftW, 3)].slice(0, height);
}

function lessonCard(lessons: Lesson[], index: number, progress: Record<string, LessonProgressView | undefined>, rightW: number): Line[] {
  const l = lessons[index]!;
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
  right.push(...wrapSegs([{ text: "分量  ", bold: true, color: C.accent }, { text: `${pageDecls(l).length > 1 ? `定理 ${pageDecls(l).length} つ・` : ""}${l.steps.length} 手${l.content.minutes ? `・約 ${l.content.minutes} 分` : ""}` }], rightW, "      "));
  right.push([{ text: "記録  ", bold: true, color: C.accent }, { text: p ? `${p.visited.length}/${l.steps.length} 手を読んだ・確認の質問に ${p.checks} 回答えた` : "まだ開いていない" }]);
  const defs = definitionsForLesson(l);
  if (defs.length) right.push(...wrapSegs([{ text: "使う定義  ", bold: true, color: C.accent }, { text: defs.map((d) => `📖 ${d.title}`).join("  ") }], rightW, "          "));
  right.push([]);
  right.push(plain(`Enter / l ${p?.lastStepId ? "続きから開く" : "開く"}　j/k 選ぶ　gg/G 最初/最後　Tab 学習画面へ`, { color: C.hl }));
  right.push(plain("「〇〇の教材を作って」と話す・打つと、新しい教材を作れる", { dim: true }));
  return right;
}

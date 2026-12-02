/**
 * 教材ページ（ライブラリ）。左にコースごとの教材と進み具合、右に選んだ教材の紹介。
 * Enter で開く。Tab で学習画面との間を行き来する。
 */
import { curriculumRows, type Curriculum, type PlannedLesson } from "../core/curriculum.ts";
import { DEFINITIONS, localized } from "../core/definitions.ts";
import { definitionsForLesson } from "./definitionPage.ts";
import type { Lesson } from "../core/types.ts";
import { pageDecls } from "../core/lesson.ts";
import { clipLine, plain, sideBySide, wrapSegs, type Line, type Seg } from "./lines.tsx";
import { texToUnicode } from "../core/tex.ts";
import { inlineMathSeg } from "./math.ts";
import { C, inline } from "./panes.ts";
import { tr } from "../core/i18n.ts";

export interface LessonProgressView {
  visited: string[];
  checks: number;
  lastStepId: string | null;
}

const GENERATED_COURSE = "チャットから作った教材";

/** 分野・コースの見出しに出す言葉（チャットから作った教材・その他は言語に合わせる。ほかは教材の言葉そのまま） */
function groupText(text: string): string {
  return text === GENERATED_COURSE ? tr(GENERATED_COURSE, "Lessons from chat") : text === "その他" ? tr("その他", "Other") : text;
}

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

/** 開閉できる見出し（分野・コース）。key は "field:…"・"course:…"。lessons はその中の教材（進み具合の数に使う） */
export type GroupRow = { kind: "field" | "course"; key: string; text: string; lessons: number[]; depth?: number };

export type LibraryRow =
  | GroupRow
  | { kind: "chapter"; text: string }
  | { kind: "section"; text: string }
  | { kind: "lesson"; key: string; lessonIndex: number; depth: number }
  | { kind: "plan"; key: string; plan: PlannedLesson; section: string }
  | { kind: "def"; key: string; defKey: string; title: string };

export const isGroupKey = (k: string) => k.startsWith("field:") || k.startsWith("course:");

/**
 * 教材ページの行（分野 → コース → 教材、そのあとにカリキュラムの章・節の木）と、選べる行の key の並び。
 * closed に入っている見出しの中は出さない。parents は行の key から、それを含む見出しの key（外側から）
 */
export function libraryItems(lessons: Lesson[], curricula: Curriculum[], closed: ReadonlySet<string> = new Set()): { rows: LibraryRow[]; keys: string[]; parents: Map<string, string[]>; groups: string[] } {
  const all: { row: LibraryRow; anc: string[] }[] = [];
  for (const cur of curricula) {
    const ck = `course:${cur.title}`;
    const group: GroupRow = { kind: "course", key: ck, text: cur.title, lessons: [] };
    all.push({ row: group, anc: [] });
    let section = "";
    for (const r of curriculumRows(cur, lessons)) {
      if (r.kind === "chapter") all.push({ row: r, anc: [ck] });
      else if (r.kind === "section") {
        section = r.text;
        all.push({ row: r, anc: [ck] });
      } else if (r.kind === "lesson") {
        group.lessons.push(r.lessonIndex);
        all.push({ row: { ...r, key: `c:${r.key}`, depth: 1 }, anc: [ck] });
      } else all.push({ row: { ...r, section }, anc: [ck] });
    }
  }
  let course = null as GroupRow | null;
  let field = null as GroupRow | null;
  for (const i of libraryOrder(lessons)) {
    const l = lessons[i]!;
    const c = courseOf(l);
    // カリキュラムのコースの教材と、予定の節から作った教材は、カリキュラムの木のほうに出す
    if (l.content.planId || curricula.some((x) => c.includes(x.title))) continue;
    const f = fieldOf(l);
    if (!field || f !== field.text) {
      field = { kind: "field", key: `field:${f}`, text: f, lessons: [] };
      all.push({ row: field, anc: [] });
      course = null;
    }
    if (!course || c !== course.text) {
      course = { kind: "course", key: `course:${f}/${c}`, text: c, lessons: [] };
      if (c !== f) all.push({ row: course, anc: [field.key] }); // 分野と同じ名のコース（チャットから作った教材）は見出しを重ねない
    }
    field.lessons.push(i);
    course.lessons.push(i);
    const anc = c !== f ? [field.key, course.key] : [field.key];
    const key = `lesson:${l.content.id}`;
    all.push({ row: { kind: "lesson", key, lessonIndex: i, depth: 0 }, anc });
    // 教材のすぐ下に、その教材で使う定義を並べる（定義は教材とセットで読む）
    for (const d of definitionsForLesson(l).map(localized)) all.push({ row: { kind: "def", key: `def:${d.key}@${key}`, defKey: d.key, title: d.title }, anc });
  }
  // カリキュラムの教材の下の定義
  const out: { row: LibraryRow; anc: string[] }[] = [];
  for (const x of all) {
    out.push(x);
    if (x.row.kind === "lesson" && x.row.key.startsWith("c:")) for (const d of definitionsForLesson(lessons[x.row.lessonIndex]!).map(localized)) out.push({ row: { kind: "def", key: `def:${d.key}@${x.row.key}`, defKey: d.key, title: d.title }, anc: x.anc });
  }
  const parents = new Map<string, string[]>();
  for (const x of out) {
    if ("key" in x.row) parents.set(x.row.key, x.anc);
    if (x.row.kind === "field" || x.row.kind === "course") x.row.depth = x.anc.length; // 字下げは木の深さで決める
  }
  const rows = out.filter((x) => !x.anc.some((a) => closed.has(a))).map((x) => x.row);
  const keys = rows.flatMap((r) => ("key" in r ? [r.key] : []));
  const groups = out.flatMap((x) => (x.row.kind === "field" || x.row.kind === "course" ? [x.row.key] : []));
  return { rows, keys, parents, groups };
}

/** 最初の開き方：選んでいる行を含む見出しだけを開き、ほかは閉じる */
export function initialClosed(lessons: Lesson[], curricula: Curriculum[], selectedKey: string): Set<string> {
  const { parents, groups } = libraryItems(lessons, curricula);
  const open = new Set(parents.get(selectedKey) ?? []);
  return new Set(groups.filter((g) => !open.has(g)));
}

export function libraryLines(
  lessons: Lesson[],
  curricula: Curriculum[],
  selectedKey: string,
  progress: Record<string, LessonProgressView | undefined>,
  width: number,
  height: number,
  closed: ReadonlySet<string> = new Set(),
): Line[] {
  const { rows } = libraryItems(lessons, curricula, closed);
  const leftW = Math.max(40, Math.floor(width * 0.46));
  const rightW = width - leftW - 3;
  const ratio = (l: Lesson) => (progress[l.content.id]?.visited.length ?? 0) / Math.max(1, l.steps.length);
  const lessonKeys = rows.flatMap((r) => (r.kind === "lesson" ? [r] : []));
  const next = (lessonKeys.find((r) => ratio(lessons[r.lessonIndex]!) > 0 && ratio(lessons[r.lessonIndex]!) < 1) ?? lessonKeys.find((r) => ratio(lessons[r.lessonIndex]!) === 0))?.key;

  const left: Line[] = [];
  let selRow = 0;
  const count = (g: GroupRow): Seg[] => {
    const done = g.lessons.filter((i) => ratio(lessons[i]!) >= 1).length;
    return [{ text: tr(`  ${g.lessons.length} 本`, `  ${g.lessons.length} ${g.lessons.length === 1 ? "lesson" : "lessons"}`), dim: true }, ...(done ? [{ text: tr(`・${done} 済`, ` · ${done} done`), color: "green" }] : [])];
  };
  for (const r of rows) {
    if (r.kind === "field" || r.kind === "course") {
      const sel = r.key === selectedKey;
      if (sel) selRow = left.length;
      const arrow: Seg = { text: closed.has(r.key) ? "▸ " : "▾ ", color: C.accent, bold: true };
      const pick: Seg = { text: sel ? "›" : " ", color: C.accent, bold: true, action: `lib:${r.key}` };
      if (r.kind === "field") {
        // 分野（学問のカテゴリ）の見出し：色の札
        if (left.length && !closed.has(r.key)) left.push([]);
        left.push(clipLine([pick, { text: " " }, arrow, { text: ` ${groupText(r.text)} `, bold: true, color: "black", bg: sel ? "#f5c451" : "#8fc1ff" }, ...count(r)], leftW));
      } else left.push(clipLine([pick, { text: r.depth ? "   " : " " }, arrow, { text: groupText(r.text), bold: true, color: C.accent, inverse: sel }, ...count(r)], leftW));
    } else if (r.kind === "chapter") left.push([{ text: ` ${r.text}`, bold: true }]);
    else if (r.kind === "section") left.push([{ text: `   ${r.text}`, dim: true }]);
    else {
      const sel = r.key === selectedKey;
      if (sel) selRow = left.length;
      // 字下げ：分野 → コース → 教材の順に深く（カリキュラムの節の中の教材はさらに深く）
      const indent = r.kind === "plan" || (r.kind === "lesson" && r.depth) ? "        " : "      ";
      if (r.kind === "def") {
        left.push(clipLine([{ text: sel ? "›" : " ", color: C.accent, bold: true, action: `lib:${r.key}` }, { text: r.key.includes("@c:") ? "             📖 " : "           📖 ", dim: true }, { text: r.title, inverse: sel, bold: sel, dim: !sel }], leftW));
        continue;
      }
      if (r.kind === "plan") {
        left.push(clipLine([{ text: sel ? "›" : " ", color: C.accent, bold: true, action: `lib:${r.key}` }, { text: `${indent}＋ ` , dim: true }, { text: r.plan.title, inverse: sel, dim: !sel }, { text: tr("（予定）", " (planned)"), dim: true }], leftW));
        continue;
      }
      if (r.kind !== "lesson") continue;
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
            ...(l.generated ? [{ text: tr(" AI 作", " by AI"), color: C.ai }] : []),
            ...(r.key === next ? [{ text: tr(" ← 次はこれ", " ← next"), color: C.hl }] : []),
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
  const sel = rows.find((r) => "key" in r && r.key === selectedKey);
  if (sel?.kind === "field" || sel?.kind === "course") {
    right.push([{ text: groupText(sel.text), bold: true }, ...count(sel)]);
    right.push([]);
    for (const i of sel.lessons) {
      const l = lessons[i]!;
      const rr = ratio(l);
      right.push(clipLine([{ text: rr >= 1 ? "✓ " : rr > 0 ? "▶ " : "○ ", color: rr >= 1 ? "green" : rr > 0 ? C.hl : undefined, dim: rr === 0 }, { text: l.content.title }, { text: "  " }, ...bar(rr, 6)], rightW));
    }
    right.push([]);
    right.push(plain(closed.has(sel.key) ? tr("Enter / l で開く　j/k 選ぶ　Tab 学習画面へ", "Enter / l open  j/k select  Tab study view") : tr("Enter / l で閉じる　h で閉じる　j/k 選ぶ　Tab 学習画面へ", "Enter / l close  h close  j/k select  Tab study view"), { color: C.hl }));
  } else if (sel?.kind === "def") {
    const d = localized(DEFINITIONS.find((x) => x.key === sel.defKey)!);
    right.push([{ text: tr(`定義：${d.title}`, `Definition: ${d.title}`), bold: true }]);
    right.push([]);
    right.push(...wrapSegs([...inline(d.paper, rightW)], rightW, ""));
    right.push([]);
    right.push(plain(tr("Enter で、この定義を使う手を開いた形で教材を開く（噛み砕いた説明・例・反例・Lean の定義。Esc で閉じる）", "Enter opens the lesson with a step using this definition expanded (Esc closes)"), { color: C.hl }));
    right.push(plain(tr("（すぐ上の教材の中で使っている定義）", "(a definition used in the lesson just above)"), { dim: true }));
  } else if (sel?.kind === "plan") {
    right.push([{ text: sel.plan.title, bold: true }, { text: "  " }, { text: tr(" まだ無い ", " Not yet made "), color: "black", bg: "yellow" }]);
    right.push(plain(sel.section, { dim: true }));
    right.push([]);
    right.push(...wrapSegs([{ text: tr("作る内容  ", "Topic  "), bold: true, color: C.accent }, { text: sel.plan.topic }], rightW, tr("          ", "       ")));
    right.push([]);
    right.push(...wrapSegs(
        [
          { text: tr("Enter でこの節の教材を作る。", "Enter makes the lesson for this section. "), color: C.hl, bold: true },
          {
            text: tr(
              "チューター（claude / codex）が案を作り、常駐の Lean で検証し、受理されたものだけをこの節に入れる（数分）。紙の証明は省略せずに書かせる。説明は AI の提案で未検証、ゴールは Lean の出力。",
              "The tutor (claude / codex) drafts it, the resident Lean checks it, and only an accepted draft is added here (a few minutes). The paper proof is written in full. Explanations are AI suggestions and unverified; goals are Lean's output.",
            ),
          },
        ],
        rightW,
        "",
      ),
    );
  } else if (sel?.kind === "lesson") {
    right.push(...lessonCard(lessons, sel.lessonIndex, progress, rightW));
  }

  const planCount = rows.filter((r) => r.kind === "plan").length;
  const head: Line[] = [
    clipLine(
      [
        { text: tr("教材", "Lessons"), bold: true, color: C.accent },
        { text: tr(`  ${lessons.length} 本・予定 ${planCount} 節（各教材の下の 📖 は、その教材で使う定義）`, `  ${lessons.length} lessons · ${planCount} planned sections (📖 marks a definition the lesson above uses)`), dim: true },
      ],
      width,
    ),
    [{ text: "─".repeat(width), dim: true }],
  ];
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
    l.proof.report.verified ? { text: tr(" Lean 検証済み ", " Verified by Lean "), color: "black", bg: "green" } : { text: tr(" Lean 未通過 ", " Not passed by Lean "), color: "white", bg: "red" },
    ...(l.generated ? [{ text: tr(" 説明は AI・未検証 ", " Explanations by AI, unverified "), color: "black", bg: "yellow" }] : []),
  ]);
  right.push([]);
  for (const part of l.content.parts) {
    const img = inlineMathSeg(part.statement.tex, {}, rightW - 4);
    right.push(img ? [{ text: "  " }, img] : plain(`  ${texToUnicode(part.statement.tex)}`, { color: C.math, bold: true }));
    right.push(...wrapSegs([{ text: "  " }, { text: part.statement.ja, dim: true }], rightW, "  "));
  }
  right.push([]);
  if (l.content.learn?.length) {
    right.push(plain(tr("学ぶこと", "What you learn"), { bold: true, color: C.accent }));
    for (const x of l.content.learn) right.push(...wrapSegs([{ text: tr("  ・", "  • ") }, { text: x }], rightW, "    "));
  }
  const pre = (l.content.prerequisites ?? []).map((id) => lessons.find((x) => x.content.id === id)?.content.title ?? id);
  const nDecls = pageDecls(l).length;
  const ind = tr("      ", "            ");
  if (pre.length) right.push(...wrapSegs([{ text: tr("前提  ", "Requires    "), bold: true, color: C.accent }, { text: pre.join(tr("、", ", ")) }], rightW, ind));
  const amount = tr(
    `${nDecls > 1 ? `定理 ${nDecls} つ・` : ""}${l.steps.length} 手${l.content.minutes ? `・約 ${l.content.minutes} 分` : ""}`,
    `${nDecls > 1 ? `${nDecls} theorems · ` : ""}${l.steps.length} steps${l.content.minutes ? ` · about ${l.content.minutes} min` : ""}`,
  );
  right.push(...wrapSegs([{ text: tr("分量  ", "Length      "), bold: true, color: C.accent }, { text: amount }], rightW, ind));
  right.push([
    { text: tr("記録  ", "Progress    "), bold: true, color: C.accent },
    { text: p ? tr(`${p.visited.length}/${l.steps.length} 手を読んだ・確認の質問に ${p.checks} 回答えた`, `Read ${p.visited.length}/${l.steps.length} steps · answered ${p.checks} check ${p.checks === 1 ? "question" : "questions"}`) : tr("まだ開いていない", "Not opened yet") },
  ]);
  const defs = definitionsForLesson(l).map(localized);
  if (defs.length) right.push(...wrapSegs([{ text: tr("使う定義  ", "Definitions "), bold: true, color: C.accent }, { text: defs.map((d) => `📖 ${d.title}`).join("  ") }], rightW, tr("          ", "            ")));
  right.push([]);
  right.push(
    plain(
      tr(
        `Enter / l ${p?.lastStepId ? "続きから開く" : "開く"}　j/k 選ぶ　h このコースを閉じる　gg/G 最初/最後　Tab 学習画面へ`,
        `Enter / l ${p?.lastStepId ? "resume" : "open"}  j/k select  h close course  gg/G first/last  Tab study view`,
      ),
      { color: C.hl },
    ),
  );
  right.push(plain(tr("「〇〇の教材を作って」と話す・打つと、新しい教材を作れる", "Say or type \"make a lesson on …\" to create a new lesson"), { dim: true }));
  return right;
}

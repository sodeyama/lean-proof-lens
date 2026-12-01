/**
 * 各ペインの中身を「行の配列」として作る。React に依存しないので単体で試せる。
 * 強調は色だけに頼らず、記号（▶ ● ░）でも分かるようにする（色の無い端末・テスト用）。
 */
import { diagramRegionIds } from "../core/lesson.ts";
import { vennGrid, zoneCounts } from "../core/diagram.ts";
import { tourReply, type ChatEntry, type ViewState } from "../core/state.ts";
import type { TourStep } from "../core/tour.ts";
import { screenBlocks } from "../core/liveTutor.ts";
import { splitInlineMath, texToUnicode } from "../core/tex.ts";
import type { TutorProviderInfo } from "../core/tutor.ts";
import type { Goal, JoinedStep, Lesson, VennRegion } from "../core/types.ts";
import { clipLine, plain, wrap, wrapSegs, type Line, type Seg } from "./lines.tsx";
import { displayMathLines, inlineMathSeg } from "./math.ts";
import stringWidth from "string-width";

export const C = {
  accent: "cyan",
  hl: "yellow",
  math: "magentaBright",
  ai: "green",
  fixed: "blue",
  warn: "red",
  dim: "gray",
} as const;

/** 文中の $…$ を数式にする。画像が使えれば tmath の画像、だめなら Unicode の文字 */
export function inline(text: string, width: number, base: Omit<Seg, "text"> = {}): Seg[] {
  return splitInlineMath(text).map((p) => {
    if (p.kind !== "math") return { text: p.text, ...base };
    return (p.tex !== undefined ? inlineMathSeg(p.tex, base, width - 4) : undefined) ?? { text: p.text, color: C.math, ...base };
  });
}

/** チャットの文：`…` は Lean の言葉として青で（バッククォートは外す）、$…$ は数式 */
export function prose(text: string, width: number, base: Omit<Seg, "text"> = {}): Seg[] {
  return text.split(/(`[^`\n]+`)/).flatMap((part) =>
    /^`[^`]+`$/.test(part) ? [{ text: part.slice(1, -1), color: "#8fc1ff", bold: true }] : part ? inline(part, width, base) : [],
  );
}

/** 別行立ての数式の行。画像が使えて原表記を見ていなければ画像、だめなら Unicode の文字 */
export function displayMath(tex: string, state: ViewState, width: number, suffix: Seg[] = []): Line[] {
  const img = state.showTexSource ? undefined : displayMathLines(tex, width, [{ text: "  " }], suffix);
  return img ?? wrapSegs([{ text: "  " }, { text: texLine(tex, state.showTexSource), color: C.math, bold: true }, ...suffix], width, "    ");
}

export function heading(text: string, width: number): Line {
  return [{ text: `─ ${text} `, bold: true, color: C.accent }, { text: "─".repeat(Math.max(0, width - stringWidth(text) - 3)), dim: true }];
}

export function texLine(tex: string, showSource: boolean): string {
  return showSource ? tex : texToUnicode(tex);
}

// ---------------------------------------------------------------------------
// 上：定理

export function headerLines(lesson: Lesson, step: JoinedStep, state: ViewState, width: number, lessonCount: number): Line[] {
  const r = lesson.proof.report;
  const badge: Seg = lesson.generated
    ? r.verified
      ? { text: " Lean が受理（AI の例） ", color: "black", bg: "green" }
      : { text: " Lean 未通過（AI の例） ", color: "white", bg: "red" }
    : r.verified
      ? { text: " Lean 検証済み ", color: "black", bg: "green" }
      : { text: " Lean 検証に失敗 ", color: "white", bg: "red" };
  const ver = `Lean ${lesson.proof.leanVersion.split(",")[0]} / Mathlib ${(lesson.proof.mathlibRev ?? "?").split(" ")[0]}`;
  const lines: Line[] = [
    [
      { text: `[${state.lessonIndex + 1}/${lessonCount}] ${lesson.content.title}`, bold: true },
      { text: "  " },
      badge,
      { text: `  ${ver}  `, dim: true },
      { text: `一手 ${step.index + 1}/${lesson.steps.length}`, color: C.accent, bold: true },
    ],
    [
      { text: "定理: ", dim: true },
      { text: step.part.statement.ja },
      { text: "   " },
      (state.showTexSource ? undefined : inlineMathSeg(step.part.statement.tex, {}, Math.max(10, width - stringWidth(step.part.statement.ja) - 10))) ??
        { text: texLine(step.part.statement.tex, state.showTexSource), color: C.math, bold: true },
    ],
  ];
  for (const w of lesson.warnings) lines.push(...wrapSegs([{ text: `⚠ ${w}`, color: C.warn }], width));
  return lines;
}

// ---------------------------------------------------------------------------
// 左：教科書の証明・説明・図

export function textbookLines(lesson: Lesson, state: ViewState, width: number, height: number): Line[] {
  const step = lesson.steps[state.stepIndex]!;
  const lines: Line[] = [];

  // 図を先に作り、残りの高さを一覧と説明に配る
  const diag = diagramLines(lesson, step, state, width, Math.floor(height * 0.45));

  // 手の一覧（現在の手の周辺だけ）
  const listHeight = Math.min(lesson.steps.length, Math.max(3, Math.floor(height * 0.22)));
  const start = Math.max(0, Math.min(state.stepIndex - Math.floor(listHeight / 2), lesson.steps.length - listHeight));
  lines.push(heading("証明の流れ", width));
  let lastPart = start > 0 ? lesson.steps[start - 1]!.part.id : "";
  for (const s of lesson.steps.slice(start, start + listHeight)) {
    if (s.part.id !== lastPart && lesson.content.parts.length > 1) lines.push(plain(`  ◆ ${s.part.title}`, { dim: true }));
    lastPart = s.part.id;
    const cur = s.index === state.stepIndex;
    lines.push([
      { text: cur ? "● " : "  ", color: C.hl, bold: true },
      { text: `${String(s.index + 1).padStart(2)}. `, dim: !cur },
      { text: s.content.title, bold: cur, color: cur ? C.hl : undefined },
    ]);
  }

  // 現在の手
  const detail: Line[] = [[]];
  detail.push(heading(`${step.index + 1}. ${step.content.title}`, width));
  for (const t of step.tex) detail.push(...displayMath(t.tex, state, width, [{ text: `  ‹${t.id}›`, dim: true }]));
  if (step.content.text) detail.push(...wrapSegs(inline(step.content.text, width), width));
  const label = lesson.generated ? "（AI の説明・未検証）" : "";
  const field = (name: string, text: string) => {
    if (!text) return;
    detail.push(...wrapSegs([{ text: `${name} `, bold: true, color: C.accent }, ...inline(text, width)], width, "  "));
  };
  field("何が変わったか", step.content.changed);
  field(`なぜ正当か${label}`, step.content.why);
  field("文法としての読み方", step.content.syntax);
  for (const n of step.part.notes ?? []) detail.push(...wrapSegs([{ text: "※ ", color: C.dim }, { text: n, dim: true }], width, "  "));

  const room = height - lines.length - (diag.length > 0 ? diag.length + 1 : 0);
  if (detail.length > room) {
    lines.push(...detail.slice(0, Math.max(0, room - 1)));
    lines.push(plain("  …（続きは画面を広げるか、狭い画面では 1 のタブで）", { dim: true }));
  } else {
    lines.push(...detail);
  }
  if (diag.length > 0) {
    lines.push([]);
    lines.push(...diag);
  }
  return lines;
}

export function diagramLines(lesson: Lesson, step: JoinedStep, state: ViewState, width: number, maxHeight = 20): Line[] {
  const d = lesson.content.diagram;
  const emphasis = state.diagramEmphasis;
  const highlighted = new Set(emphasis?.regionId ? [emphasis.regionId] : step.content.diagramRegions);
  const hlBg = emphasis ? "magenta" : "cyan";
  const lines: Line[] = [];
  if (d.kind === "venn") {
    lines.push(heading(`図${emphasis ? "（強調中）" : ""}`, width));
    const w = Math.min(44, Math.max(24, width - 2));
    const h = Math.max(6, Math.min(Math.round(w / 3.4), maxHeight - 4));
    const grid = vennGrid(w, h, { a: d.sets[0], b: d.sets[1], universe: d.universe }, step.content.point as VennRegion | undefined);
    for (const row of grid) {
      const line: Line = [];
      for (const cell of row) {
        const on = cell.region !== null && highlighted.has(cell.region);
        const ch = on && cell.ch === " " ? "░" : cell.ch;
        const seg: Seg = on ? { text: ch, bg: hlBg, color: "black" } : { text: ch, dim: cell.edge };
        const prev = line[line.length - 1];
        if (prev && prev.bg === seg.bg && prev.dim === seg.dim && prev.color === seg.color) prev.text += ch;
        else line.push(seg);
      }
      lines.push(line);
    }
    const names: Record<string, string> = {
      outside: `${d.sets[0]} にも ${d.sets[1]} にも属さない`,
      a: `${d.sets[0]} だけ`,
      b: `${d.sets[1]} だけ`,
      ab: `${d.sets[0]} と ${d.sets[1]} の両方`,
    };
    const on = [...highlighted].map((r) => names[r] ?? r);
    lines.push(...wrapSegs([{ text: "░ 光っている領域: ", dim: true }, { text: on.length ? on.join("、") : "なし" }], width));
    if (d.note) lines.push(...wrapSegs([{ text: d.note, dim: true }], width));
  } else if (d.kind === "bars") {
    lines.push(heading(`図：ゾーンごとの度数${emphasis ? "（強調中）" : ""}`, width));
    const { zones, outside } = zoneCounts(d.edges, d.samples);
    const max = Math.max(1, ...zones.map((z) => z.count));
    const barW = Math.max(6, Math.min(30, width - 26));
    for (const z of zones) {
      const on = highlighted.has(z.id);
      const n = Math.round((z.count / max) * barW);
      lines.push([
        { text: on ? "▶ " : "  ", color: C.hl, bold: true },
        { text: `[${String(z.lo).padStart(2)},${String(z.hi).padStart(2)}) `, bold: on },
        { text: "█".repeat(n), color: on ? (emphasis ? "magenta" : "cyan") : "gray" },
        { text: ` ${z.count} (${Math.round(z.ratio * 100)}%)`, bold: on },
      ]);
    }
    for (const id of [...highlighted].filter((r) => r.startsWith("edge:"))) {
      const e = Number(id.slice(5));
      const upper = zones.find((z) => z.lo === e);
      const lower = zones.find((z) => z.hi === e);
      lines.push(...wrapSegs([
        { text: `▶ 境界 ${e} ${d.unit}: `, color: C.hl, bold: true },
        { text: `${upper ? `[${upper.lo},${upper.hi}) に入り` : ""}${lower ? `、[${lower.lo},${lower.hi}) には入らない` : ""}` },
      ], width));
    }
    lines.push(plain(`  標本 ${d.samples.length} 個（範囲外 ${outside}）・単位 ${d.unit}`, { dim: true }));
    if (d.note) lines.push(...wrapSegs([{ text: d.note, dim: true }], width));
  }
  return lines;
}

// ---------------------------------------------------------------------------
// 右：Lean のコードと前後の状態

export function goalLines(goals: Goal[], width: number, emptyText: string): Line[] {
  if (goals.length === 0) return [plain(`  ${emptyText}`, { color: "green" })];
  const lines: Line[] = [];
  goals.forEach((g, i) => {
    if (goals.length > 1 || g.case) lines.push(plain(`  ゴール ${i + 1}/${goals.length}${g.case ? `  case ${g.case}` : ""}`, { dim: true }));
    for (const h of g.hyps) {
      lines.push(...wrapSegs([{ text: "  " }, { text: h.name, color: h.inaccessible ? C.dim : "white", bold: true }, { text: " : " }, { text: h.type }], width, "      "));
    }
    lines.push(...wrapSegs([{ text: "  ⊢ ", color: C.hl, bold: true }, { text: g.target, bold: true }], width, "    "));
  });
  return lines;
}

export function leanLines(lesson: Lesson, state: ViewState, width: number, height: number): Line[] {
  const step = lesson.steps[state.stepIndex]!;
  const src = lesson.proof.source.split("\n");
  const r = step.proof.range;
  const lines: Line[] = [];
  lines.push(heading(`Lean（${lesson.generated ? "AI の例" : lesson.content.leanFile.split("/").pop()}）`, width));

  // 宣言の範囲を中心に、選択中の手が見える窓を出す
  const codeHeight = Math.max(6, Math.floor(height * 0.5));
  const cursor = state.leanLine ?? r.start.line;
  const center = Math.round((r.start.line + r.end.line) / 2);
  let top = Math.max(1, Math.min(center - Math.floor(codeHeight / 2), src.length - codeHeight + 1));
  if (cursor < top) top = cursor;
  if (cursor >= top + codeHeight) top = cursor - codeHeight + 1;
  for (let ln = top; ln < top + codeHeight && ln <= src.length; ln++) {
    const text = src[ln - 1] ?? "";
    const inStep = r.start.line <= ln && ln <= r.end.line;
    const isMarker = /--\s*@step/.test(text);
    const shown = isMarker ? text.replace(/--\s*@step\s+(\S+)/, "-- ($1)") : text;
    lines.push([
      { text: ln === cursor ? "›" : " ", color: C.accent, bold: true },
      { text: inStep ? "▶" : " ", color: C.hl, bold: true },
      { text: `${String(ln).padStart(3)} `, dim: true },
      inStep ? { text: shown, color: "black", bg: C.hl } : { text: shown, dim: isMarker },
    ]);
  }

  const last = lesson.steps.filter((s) => s.proof.decl === step.proof.decl).at(-1);
  const closedText = last?.stepId === step.stepId ? "ゴールなし：証明が完了した" : "この枝のゴールは閉じた（残りは他の枝）";
  lines.push(heading("前の状態（Lean の出力）", width));
  lines.push(...goalLines(step.proof.goalsBefore, width, "ゴールなし"));
  lines.push(heading("後の状態（Lean の出力）", width));
  lines.push(...goalLines(step.proof.goalsAfter, width, closedText));
  const axioms = lesson.proof.report.axiomsByDecl[step.proof.decl];
  if (axioms) {
    lines.push(plain(`  この定理が使う公理: ${axioms.length ? axioms.join(", ") : "なし"}`, { dim: true }));
  } else if (step.proof.decl.startsWith("example@")) {
    lines.push(plain("  example は名前が無いため公理の一覧は出せない（sorry と未完のゴールは検査済み）", { dim: true }));
  }
  return lines;
}

// ---------------------------------------------------------------------------
// 解説の道のり（真ん中のペインを段ごとに切り替える）

/** 練習で書いている行（ツアーが学習者のコードを指すとき） */
export interface TourPracticeSource {
  lines: string[];
  label: string;
}

/** 光らせる行。部分の指定があれば、そこだけ強く（反転）、残りは弱く光らせる */
function focusSegs(text: string, part?: string): Seg[] {
  const i = part ? text.indexOf(part) : -1;
  if (!part || i < 0) return [{ text: text || " ", color: "black", bg: C.hl, bold: true }];
  return [
    { text: text.slice(0, i), color: C.hl },
    { text: part, color: "black", bg: C.hl, bold: true },
    { text: text.slice(i + part.length), color: C.hl },
  ];
}

export function tourLines(lesson: Lesson, state: ViewState, width: number, height: number, practice?: TourPracticeSource): Line[] | null {
  const e = tourReply(state);
  const tour = e?.reply?.tour;
  if (!state.tour || !e || !tour) return null;
  const idx = Math.min(state.tour.index, tour.steps.length - 1);
  const cur: TourStep = tour.steps[idx]!;
  const who = e.isAI ? `AI（${e.source}）の説明` : "固定の説明（AI ではない）";
  const lines: Line[] = [];
  lines.push([
    { text: `─ 解説 ${idx + 1}/${tour.steps.length}：`, bold: true, color: C.accent },
    { text: cur.title, bold: true, color: C.hl },
    { text: ` ─ ${who}`, dim: true },
  ]);
  // 進み具合
  lines.push([
    { text: "  " },
    ...tour.steps.map((s, i): Seg => ({ text: i === idx ? `● ${s.title} ` : i < idx ? "✓ " : "○ ", color: i === idx ? C.hl : i < idx ? "green" : C.dim, bold: i === idx })),
  ]);
  lines.push([]);

  // 説明（光らせた場所のすぐ下に出す）
  const note: Line[] = [];
  note.push(...wrapSegs([{ text: "┃ ", color: C.hl, bold: true }, ...inline(cur.explain, width - 4)], width, "┃ ").map((l) => l.map((sg, i) => (i === 0 && sg.text === "┃ " ? { ...sg, color: C.hl, bold: true } : sg))));
  if (cur.tex) note.push(...displayMath(cur.tex, state, width).map((l): Line => [{ text: "┃", color: C.hl, bold: true }, ...l]));

  const f = cur.focus;
  if (f.kind === "lines") {
    const src = tour.target === "practice" && practice ? practice.lines : lesson.proof.source.split("\n");
    const label = tour.target === "practice" && practice ? practice.label : `Lean（${lesson.content.leanFile.split("/").pop()}）`;
    lines.push(plain(`  ${label}`, { dim: true }));
    const room = Math.max(4, height - lines.length - note.length - 4);
    const span = f.end - f.start + 1;
    const before = Math.max(1, Math.min(4, Math.floor((room - span) / 2)));
    const top = Math.max(1, f.start - before);
    const shownEnd = Math.min(src.length, Math.max(f.end, top + room - 1));
    for (let ln = top; ln <= shownEnd; ln++) {
      const raw = src[ln - 1] ?? "";
      const text = /--\s*@step/.test(raw) ? raw.replace(/--\s*@step\s+(\S+)/, "-- ($1)") : raw;
      const on = f.start <= ln && ln <= f.end;
      const segs: Seg[] = [
        { text: on ? "▶" : " ", color: C.hl, bold: true },
        { text: `${String(ln).padStart(3)} `, dim: !on },
        ...(on ? focusSegs(text, f.text) : [{ text, dim: true }]),
      ];
      // 光らせる行は切らずに折り返す（指した部分が行末にあっても見えるように）
      if (on) lines.push(...wrapSegs(segs, width, "     "));
      else lines.push(clipLine(segs, width));
      if (ln === f.end) lines.push(...note);
    }
  } else if (f.kind === "goals") {
    const step = lesson.steps[state.stepIndex]!;
    const goals = f.which === "before" ? step.proof.goalsBefore : step.proof.goalsAfter;
    lines.push(heading(`${f.which === "before" ? "前" : "後"}の状態（Lean の出力）`, width));
    lines.push(...goalLines(goals, width, f.which === "before" ? "ゴールなし" : "この枝のゴールは閉じた"));
    lines.push([]);
    lines.push(...note);
  } else {
    lines.push(...note);
  }
  lines.push([]);
  lines.push(plain(idx < tour.steps.length - 1 ? "l / Enter 次の段へ · h 前の段 · Esc 解説を閉じる" : "h 前の段 · Esc 解説を閉じる（r でもう一度開く）", { dim: true }));
  return lines;
}

// ---------------------------------------------------------------------------
// チューター

export interface TutorView {
  provider: TutorProviderInfo;
  voiceText: string;
  speakOn: boolean;
  recording: "idle" | "recording" | "transcribing";
  /** 声のチューター（Gemini Live）とつながっているときの状態 */
  live?: { status: "connecting" | "listening" | "thinking" | "speaking"; level?: number };
}

function sourceSeg(e: ChatEntry): Seg {
  if (e.role === "user") return { text: "あなた", bold: true, color: "white" };
  if (e.role === "system") return { text: "案内", color: C.dim };
  return e.isAI ? { text: `AI（${e.source}）`, bold: true, color: C.ai } : { text: "固定ヒント（AI ではない）", bold: true, color: C.fixed };
}

export function chatEntryLines(e: ChatEntry, lesson: Lesson, state: ViewState, width: number): Line[] {
  const lines: Line[] = [];
  const cur = lesson.steps[state.stepIndex];
  const about = e.stepId && e.stepId !== cur?.stepId ? `（${e.stepId} について）` : "";
  const otherLesson = e.lessonId && e.lessonId !== lesson.content.id ? `（教材 ${e.lessonId}）` : "";
  if (e.role === "system") {
    // 案内は見出しを付けず、目立たない一行で
    return wrapSegs([{ text: "· ", dim: true }, { text: e.text, dim: true }], width, "  ");
  }
  // 読みやすく：発言者の行の下に、本文を 2 字下げで。節（読み方・理由・ヒント）は見出しを 1 行にして、本文をそろえる
  const IND = "  ";
  const W = Math.max(20, width - 1); // 右端にも 1 桁の余白
  lines.push([e.role === "user" ? { text: "▍", color: "white" } : { text: "▍", color: e.isAI ? C.ai : C.fixed }, sourceSeg(e), { text: ` ${about}${otherLesson}`, dim: true }]);
  if (e.screen?.length) {
    // 声のチューターが画面に出したもの（声の文字は同じ内容なので重ねない）
    for (const b of e.screen.flatMap(screenBlocks)) {
      if (b.kind === "heading") lines.push(...wrapSegs([{ text: IND }, { text: b.text, bold: true, color: C.accent }], W, IND));
      else if (b.kind === "text") lines.push(...wrapSegs([{ text: IND }, ...prose(b.text, W - 2)], W, IND));
      else if (b.kind === "math") lines.push(...displayMath(b.tex, state, W));
      else for (const c of b.text.split("\n")) lines.push(...wrapSegs([{ text: `${IND}  ` }, { text: c, color: "#8fc1ff" }], W, `${IND}    `));
    }
  } else lines.push(...wrapSegs([{ text: IND }, ...prose(e.text, W - 2)], W, IND));
  const r = e.reply;
  if (r) {
    const section = (label: string, text: string) => {
      lines.push([]);
      lines.push([{ text: IND }, { text: label, bold: true, color: C.accent }]);
      lines.push(...wrapSegs([{ text: `${IND}  ` }, ...prose(text, W - 4)], W, `${IND}  `));
    };
    if (r.reading) section("読み方", r.reading);
    if (r.reason) section("理由", r.reason);
    if (r.hint) section("ヒント", r.hint);
    if (r.tex.length) lines.push([]);
    for (const t of r.tex) lines.push(...displayMath(t, state, W));
    if (r.tour || r.refs.length || r.suggest) lines.push([]);
    if (r.tour) {
      const open = state.tour?.requestId === e.requestId;
      lines.push(...wrapSegs([{ text: open ? "  ▶ 真ん中で解説中：" : "  解説（r で開く）：", color: C.accent, bold: true }, { text: r.tour.steps.map((s, i) => `${open && i === state.tour!.index ? "●" : `${i + 1}.`}${s.title}`).join("  ") }], width, "    "));
    }
    if (r.refs.length) lines.push(plain(`  出典の手: ${r.refs.join(", ")}`, { dim: true }));
    if (r.suggest?.name === "go_to_step") lines.push(plain(`  提案: ${r.suggest.stepId} へ移動（Ctrl+G）`, { color: C.accent }));
    if (r.lean) {
      lines.push(...wrapSegs([{ text: "  Lean の例: ", bold: true }, { text: r.lean.purpose }], width, "    "));
      const g = e.generated;
      const status: Seg = !g
        ? { text: "  未検証", color: C.warn }
        : g.state === "checking"
          ? { text: "  Lean で検証中…", color: C.hl }
          : g.state === "rejected"
            ? { text: `  実行を拒否: ${g.reason}`, color: C.warn }
            : g.state === "failed"
              ? { text: `  Lean が受理しなかった: ${g.problems[0] ?? ""}`, color: C.warn }
              : { text: "  Lean が受理した。教材ページ（Tab）の「チャットから作った教材」に追加した", color: "green" };
      lines.push(...wrapSegs([status], width, "    "));
    }
    if (r.check) {
      const waiting = state.check?.requestId === e.requestId;
      lines.push([]);
      lines.push(plain("┌ 確認の質問", { color: C.hl, bold: true }));
      lines.push(...wrapSegs([{ text: "│ ", color: C.hl }, ...prose(r.check, width - 2, { bold: true })], width, "│ ").map((l) => l.map((sg, i) => (i === 0 && sg.text === "│ " ? { ...sg, color: C.hl } : sg))));
      lines.push(plain(waiting ? "└ 声か文字で答えると、チューターが見る（Esc でとばす）" : "└ （答えた／とばした）", { color: C.hl, dim: !waiting }));
    }
    if (e.isAI) lines.push(plain("  ※ AI の説明。Lean が確認したのは「前後の状態」だけ", { dim: true }));
  }
  return lines;
}

export function tutorLines(lesson: Lesson, state: ViewState, view: TutorView, width: number, height: number): Line[] {
  const head: Line[] = [
    [{ text: "チューター  ", bold: true, color: C.accent }, { text: view.provider.label, bold: true, color: view.provider.isAI ? C.ai : C.fixed }, { text: view.speakOn ? "  🔊 読み上げ ON" : "", color: C.ai }],
    ...wrapSegs([{ text: view.provider.external ? `⚠ ${view.provider.destination}` : view.provider.destination, color: view.provider.external ? C.hl : C.dim, dim: !view.provider.external }], width),
    [{ text: "─".repeat(width), dim: true }],
  ];
  const body: Line[] = [];
  for (const e of state.chat) {
    body.push(...chatEntryLines(e, lesson, state, width));
    body.push([]);
  }
  if (state.pending) body.push(plain("… 考えています（Esc で取り消す）", { color: C.hl, bold: true }));
  if (view.live) {
    const word = { connecting: "つないでいます…", listening: "聞いています（話しかけてください）", thinking: "考えています", speaking: "話しています（話しかけるか Esc で止める）" }[view.live.status];
    const lv = view.live.level === undefined ? "" : ` ${"▮".repeat(Math.max(0, Math.min(8, Math.round((view.live.level + 60) / 6))))}`;
    body.push([{ text: "● 会話中 ", color: "red", bold: true }, { text: word, color: C.hl }, { text: lv, color: "red" }, { text: "　Ctrl+R で終える", dim: true }]);
  }
  if (view.recording === "recording") body.push(plain("● 聞いています（Ctrl+R を押したまま話して離す／1 回押しなら黙ると止まる）", { color: "red", bold: true }));
  if (view.recording === "transcribing") body.push(plain("… 文字にしています", { color: C.hl }));
  if (state.clarification) {
    body.push(...wrapSegs([{ text: `? ${state.clarification.prompt}`, bold: true, color: C.hl }], width));
    state.clarification.options.forEach((o, i) => body.push(plain(`  [${i + 1}] ${o.label}`, { color: C.hl })));
    body.push(plain("  [Esc] 取り消す", { dim: true }));
  }
  const room = Math.max(1, height - head.length);
  return [...head, ...body.slice(Math.max(0, body.length - room))];
}

export function helpLines(width: number): Line[] {
  const rows: [string, string][] = [
    ["話す・打つ", "何でも質問する。「次の一手」「一つ戻って」「図を強調して」は操作として、ほかは質問として扱う"],
    ["Ctrl+R", "Gemini の鍵があれば、声のチューターとの会話を始める・終える（話しかけるか Esc で答えを止める）。無ければ、押したまま話して離す"],
    ["i / a", "英字で打ち始める（入力モード）。/ はコマンドを打ち始める。Esc で操作のキーへ戻る。日本語はそのまま打てる"],
    ["j / k（↑ ↓）", "レンズで行を選ぶ（開いた中の行も。入力欄が空のとき）。教材ページでは教材を選ぶ"],
    ["gg / G", "最初・最後の行へ（レンズ・教材ページ・Lean の行）"],
    ["l / Enter（→）", "選んだ行（手・補題・定義・仮定）をその場で開く。開いていれば閉じる。解説中は次の段"],
    ["h（←）", "開いたものを内側から閉じる。解説中は前の段"],
    ["Backspace", "全部閉じて全容へ（入力欄が空のとき）"],
    ["Ctrl+N / Ctrl+P", "次・前の一手（手を開いていれば、新しい手を開く）"],
    ["Enter", "送る（入力欄が空で解説中なら次の段）"],
    ["Esc", "会話の答えを止める・待っている質問を取り消す → 入力を消す → 解説を閉じる → 開いたものを内側から閉じる → 確認の質問をとばす → 書くのをやめる"],
    ["Ctrl+E", "この一手を説明して（ステージで段ごとに）"],
    ["Ctrl+W", "自分で書く（いまの定理を Lean で。\\in → ∈ のように記号を入れる）"],
    ["Ctrl+T", "書いたものをチューターに見てもらう"],
    ["Ctrl+O", "読み上げ ON / OFF"],
    ["Ctrl+G", "チューターの移動の提案に従う"],
    ["Tab", "教材ページ ⇄ 学習画面"],
    ["Ctrl+F / Ctrl+B", "学習画面では次・前の定理のページへ（1 ページ 1 定理）。教材ページでは 1 画面分送る／戻す（ホイールは 3 行ずつ）"],
    ["/tutor claude|codex|fixed", "チューターを切り替える"],
    ["/go 3 /go dm.split /diagram outside", "テキストでの操作"],
    ["Ctrl+C", "終了"],
  ];
  const lines: Line[] = [heading("操作（? で閉じる）", width)];
  for (const [k, v] of rows) lines.push(...wrapSegs([{ text: k, bold: true, color: C.accent }, { text: `  ${v}` }], width, "    "));
  return lines;
}

export function regionList(lesson: Lesson): string {
  return diagramRegionIds(lesson.content).join(", ");
}

export { wrap };

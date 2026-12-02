/**
 * レンズの画面（学習画面の左）。最初に全容（定理の主張と、証明全体の Lean ⇄ 紙の対訳）を出し、
 * 選んだ行の下に、その中身を「その場で」開く（他の行はそのまま、行が増える）。開いた中でさらに開くと入れ子になる。
 *
 * 見た目（案 X：カード）
 * - 開いた中身は、左（Lean）を青みの地、右（紙）を生成りの地のカードで包み、左右を同じ高さの対で並べる。
 * - 入れ子の段ごとに、左の帯の色を変える（黄 → 緑 → 桃 → 水色）。
 * - 色の役割：Lean の名前は青、紙の文は生成り、数式は桃、選んだ行は紺の地、消えたゴールは赤の取り消し線、新しく出たものは緑。
 */
import { DEFINITIONS, localized } from "../core/definitions.ts";
import { diffGoals } from "../core/goalDiff.ts";
import { evidenceLabel, focusLabel, itemAt, leanNameOfDefinition, lensItems, sameCursor, type Cursor, type Focus, type LensContext, type LensItem, type OpenLevel } from "../core/lens.ts";
import { glossForCode, lemmaGloss, tacticGloss } from "../core/leanGloss.ts";
import { tr } from "../core/i18n.ts";
import { readHyp, readTarget } from "../core/leanReading.ts";
import { findFactor, formulaRows, pageFormula, pageOf } from "../core/lesson.ts";
import type { Evidence, FormulaContent, FormulaFactor, Lesson } from "../core/types.ts";
import type { ViewState } from "../core/state.ts";
import stringWidth from "string-width";
import { clipLine, plain, wrapSegs, type Line, type Seg } from "./lines.tsx";
import { C, diagramLines, displayMath, inline } from "./panes.ts";
import { contentFigure, definitionFigure, nameFigure, partFigures, stepContentFigures, stepFigure, type Figure } from "../core/figures.ts";
import { figureLines } from "./math.ts";
import { leanSegs, stepCodeLines, stepStateLines } from "./stage.ts";

export const LENS = {
  leanBg: "#151b26",
  paperBg: "#1d1b17",
  paper: "#f1e7d0",
  lean: "#8fc1ff",
  sel: "#263449",
  faint: "#3b404b",
  rails: ["#f5c451", "#82d99a", "#f0a6dd", "#7fd6e8"],
};

const CIRCLED = "①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳";

/** 札の色。鍵は札の種類（日本語の名前を id に使う。画面の文字は tagText で言語に合わせる） */
const PILL: Record<string, string> = {
  定理: "#8fc1ff", 補題: "#f3cf7a", 定義: "#7fd6e8", 仮定: "#a6e3a1", タクティク: "#d7a6f0", 状態: "#5b616d", 手: "#a6e3a1", 名前: "#cfd3da", 教材: "#82d99a",
  式: "#f0a6dd", 部品: "#f0a6dd", 段: "#f5c451", 問い: "#f5c451", 用語: "#7fd6e8",
};

/** 確かさの印の色 */
const EVIDENCE_COLOR: Record<Evidence, string> = { proved: "#82d99a", sampled: "#f3cf7a", definition: "#7fd6e8", explained: "#3b404b" };

/** 札の種類の、画面に出す言葉 */
function tagText(tag: string): string {
  const en: Record<string, string> = {
    定理: "Theorem", 補題: "Lemma", 定義: "Definition", 仮定: "Hypothesis", タクティク: "Tactic", 状態: "State", 手: "Step", 名前: "Name", 教材: "Lesson",
    式: "Formula", 部品: "Part", 段: "Stage", 問い: "Question", 用語: "Term",
  };
  return tr(tag, en[tag] ?? tag);
}

/** 札。tag は種類（色を決める）、text は出す文字（省けば種類の名前） */
function pill(tag: string, text = tagText(tag)): Seg {
  return { text: ` ${text} `, color: tag === "状態" ? "#e6e8ec" : "#111111", bg: PILL[tag] ?? "#cfd3da", bold: true };
}

/** 確かさの印の札 */
function evidencePill(e: Evidence): Seg {
  return { text: ` ${evidenceLabel(e)} `, color: e === "explained" ? "#e6e8ec" : "#111111", bg: EVIDENCE_COLOR[e], bold: true };
}

const width = (l: Line) => l.reduce((a, s) => a + stringWidth(s.text), 0);

/** 幅 w に切って詰め、地の色を付ける（地の色が付いていない断片だけ） */
function fill(line: Line, w: number, bg?: string): Line {
  const l = clipLine(line, w);
  const pad = Math.max(0, w - width(l));
  const out = bg ? l.map((s) => (s.bg ? s : { ...s, bg })) : l;
  return pad > 0 ? [...out, { text: " ".repeat(pad), ...(bg ? { bg } : {}) }] : out;
}

const paperSegs = (text: string, w: number, extra: Omit<Seg, "text"> = {}) => inline(text, w, { color: LENS.paper, ...extra });

/** 図を画像の行にし、下に小さく説明を付ける（画像が使えなければ空） */
function figureBlock(f: Figure | null, w: number, prefix = ""): Line[] {
  if (!f) return [];
  const img = figureLines(f, w, prefix);
  if (!img) return [];
  return [[], ...img, ...wrapW([{ text: `${prefix}${tr("図：", "Figure: ")}${f.caption}`, color: "#7b818d" }], w, prefix)];
}

// ---------------------------------------------------------------------------
// 開いた中身：左右の対

interface Pair {
  leftLabel: string;
  left: Line[];
  rightLabel: string;
  right: Line[];
}

function label(text: string): Line {
  return text ? [{ text, color: "#7b818d", bold: true }] : [];
}

function wrapW(segs: Seg[], w: number, indent = ""): Line[] {
  return wrapSegs(segs, w, indent);
}

/** 一手を開いたとき：左に Lean の状態と言葉、右に何が変わったか・なぜ正当か */
function stepPairs(ctx: LensContext, state: ViewState, index: number, lw: number, rw: number): Pair[] {
  const { lesson } = ctx;
  const s = lesson.steps[index]!;
  const diff = diffGoals(s.proof.goalsBefore, s.proof.goalsAfter);
  const left: Line[] = [];
  for (const v of diff.before.slice(0, 3)) {
    left.push(...wrapW([{ text: tr("前 ", "Before "), color: "#7b818d" }, { text: "⊢ " }, v.mark === "gone" ? { text: v.goal.target, color: "red", strike: true } : { text: v.goal.target }], lw, "     "));
  }
  if (diff.after.length === 0) left.push([{ text: tr("後 ", "After "), color: "#7b818d" }, { text: pageOf(lesson, index).last === index ? tr("✓ 証明が閉じた", "✓ Proof complete") : tr("✓ この枝は閉じた", "✓ This branch is closed"), color: "green", bold: true }]);
  for (const v of diff.after.slice(0, 3)) {
    for (const h of v.hyps.filter((x) => x.mark === "new").slice(0, 3)) left.push(...wrapW([{ text: "＋ ", color: "green" }, { text: `${h.hyp.name} : ${h.hyp.type}`, color: "green" }], lw, "     "));
    left.push(...wrapW([{ text: tr("後 ", "After "), color: "#7b818d" }, { text: "⊢ " }, v.mark === "new" ? { text: v.goal.target, color: "green", bold: true } : { text: v.goal.target }], lw, "     "));
  }
  const code = lesson.proof.source.split("\n").slice(s.proof.range.start.line - 1, s.proof.range.end.line).join("\n");
  const words: Line[] = [];
  for (const g of glossForCode(code).slice(0, 4)) words.push(...wrapW([{ text: g.term, color: LENS.lean, bold: true }, { text: `  ${g.meaning}`, color: "#9aa0ab" }], lw, "   "));
  if (s.content.syntax) {
    const lab = tr("読み方  ", "Reading  ");
    words.push(...wrapW([{ text: lab, color: "#7b818d" }, ...inline(s.content.syntax, lw - stringWidth(lab))], lw, " ".repeat(stringWidth(lab))));
  }
  const why: Line[] = [...wrapW(paperSegs(s.content.why || "", rw), rw)];
  for (const t of s.tex.slice(0, 2)) why.push(...displayMath(t.tex, state, rw));
  // その手の図：教材の図（figureIds）と、教材のベン図・棒グラフ（注目する領域に色）。画像が使えなければ文字の図
  for (const f of stepContentFigures(lesson, index)) why.push(...figureBlock(f, rw));
  const sf = stepFigure(lesson, index);
  const fig = figureBlock(sf, rw);
  if (fig.length) why.push(...fig);
  else if (sf) why.push([], ...diagramLines(lesson, s, { ...state, stepIndex: index }, rw, 12));
  return [
    { leftLabel: tr("LEAN の状態", "LEAN STATE"), left, rightLabel: tr("何が変わったか", "What changed"), right: wrapW(paperSegs(s.content.changed || tr("（説明なし）", "(no explanation)"), rw), rw) },
    { leftLabel: tr("LEAN の言葉", "LEAN WORDS"), left: words, rightLabel: lesson.generated ? tr("なぜ正当か（AI・未検証）", "Why it is valid (AI, unverified)") : tr("なぜ正当か", "Why it is valid"), right: why },
  ];
}

function pendingLine(inspect: boolean): Line {
  return [{ text: inspect ? tr("Lean に問い合わせています…", "Asking Lean…") : tr("（常駐の Lean が無効）", "(resident Lean is off)"), color: "#7b818d" }];
}

function leanText(text: string, w: number, max = 10): Line[] {
  return text
    .split("\n")
    .slice(0, max)
    .flatMap((l) => wrapW([{ text: l, color: LENS.lean }], w, "    "));
}

/** 焦点ごとの、開いた中身の対 */
function focusPairs(f: Focus, ctx: LensContext, state: ViewState, lw: number, rw: number, inspect: boolean): Pair[] | Line[] {
  switch (f.kind) {
    case "step":
      return stepPairs(ctx, state, f.index, lw, rw);
    case "def": {
      const found = DEFINITIONS.find((x) => x.key === f.key);
      const d = found ? localized(found) : undefined;
      if (!d) return [plain(tr("（定義が見つかりません）", "(definition not found)"), { dim: true })];
      const main = leanNameOfDefinition(d);
      const info = main ? ctx.infos[main] : undefined;
      const lean: Line[] = [[{ text: d.lean.join(tr("・", " · ")), color: LENS.lean, bold: true }]];
      if (main && info === undefined) lean.push(pendingLine(inspect));
      else if (info && info.kind !== "missing") lean.push(...leanText(info.print ?? info.check, lw));
      const more: Line[] = [];
      if (d.explain) more.push(...wrapW(paperSegs(d.explain, rw), rw));
      if (d.examples?.length) more.push(...wrapW([{ text: tr("例  ", "Example  "), color: "#7b818d" }, ...paperSegs(d.examples.slice(0, 2).join(tr("　／　", " / ")), rw - stringWidth(tr("例  ", "Example  ")))], rw, "    "));
      if (d.nonExamples?.length) more.push(...wrapW([{ text: tr("反例  ", "Non-example  "), color: "#7b818d" }, ...paperSegs(d.nonExamples.slice(0, 2).join(tr("　／　", " / ")), rw - stringWidth(tr("反例  ", "Non-example  ")))], rw, "      "));
      return [
        { leftLabel: info?.print ? "#print" : tr("LEAN の名前", "LEAN NAME"), left: lean, rightLabel: tr("紙の定義", "Definition on paper"), right: [...wrapW(paperSegs(d.paper, rw), rw), ...figureBlock(definitionFigure(d.key), rw)] },
        ...(more.length ? [{ leftLabel: "", left: [], rightLabel: tr("噛み砕くと", "In plain words"), right: more }] : []),
      ];
    }
    case "name": {
      const info = ctx.infos[f.name];
      const gloss = lemmaGloss(f.name);
      const left: Line[] = info === undefined ? [pendingLine(inspect)] : info.kind === "missing" ? [[{ text: tr("Lean で見つからない（局所の名前かもしれない）", "Not found in Lean (maybe a local name)"), color: "#7b818d" }]] : leanText(info.check, lw, 6);
      const right: Line[] = [];
      if (gloss) right.push(...wrapW(paperSegs(gloss, rw), rw));
      const stmt = info && info.kind !== "missing" ? /:\s*(.+)$/s.exec(info.check.replace(/\n\s*/g, " "))?.[1] : undefined;
      if (stmt && info?.kind !== "class" && info?.kind !== "structure") right.push(...wrapW(paperSegs(readTarget(stmt.replace(/^∀\s*(?:\{[^}]*\}|\([^)]*\)|\[[^\]]*\]|⦃[^⦄]*⦄|\s)+,\s*/, "")), rw), rw));
      if (right.length === 0) right.push([{ text: tr("（紙の言葉の説明はまだ無い。左の Lean の主張と、下の名前から読む）", "(No plain-words explanation yet. Read it from the Lean statement on the left and the names below)"), color: "#7b818d" }]);
      right.push(...figureBlock(nameFigure(info?.resolved ?? f.name) ?? nameFigure(f.name), rw));
      const pairs: Pair[] = [{ leftLabel: "#check", left, rightLabel: tr("紙では", "On paper"), right }];
      if (info?.print) pairs.push({ leftLabel: "#print", left: leanText(info.print, lw, 12), rightLabel: "", right: [] });
      return pairs;
    }
    case "hyp":
      return [{ leftLabel: tr("仮定", "Hypothesis"), left: wrapW([{ text: `${f.name} : ${f.type}`, color: LENS.lean }], lw, "   "), rightLabel: tr("紙では", "On paper"), right: wrapW(paperSegs(`${readHyp(f.name, f.type)}${tr("（定理の仮定。証明のはじめから使ってよい）", " (a hypothesis of the theorem, usable from the start of the proof)")}`, rw), rw) }];
    case "tactic": {
      const s = ctx.lesson.steps[f.stepIndex]!;
      return [
        {
          leftLabel: tr("LEAN の言葉", "LEAN WORDS"),
          left: [[{ text: f.name, color: LENS.lean, bold: true }], ...(s.content.syntax ? wrapW(inline(s.content.syntax, lw), lw) : [])],
          rightLabel: tr("意味", "Meaning"),
          right: wrapW(paperSegs(tacticGloss(f.name) ?? "", rw), rw),
        },
      ];
    }
    case "goals":
      return stepStateLines(ctx.lesson, { ...state, stepIndex: f.stepIndex }, lw + rw + 3, 400);
    case "factor":
      return factorPairs(ctx, state, f.id, lw, rw);
    case "theorem":
      return [];
  }
}

/** 教材の図（id で引く）を画像の行に */
function figuresById(lesson: Lesson, ids: string[] | undefined, w: number): Line[] {
  const figs = lesson.content.figures ?? [];
  return (ids ?? []).flatMap((id) => {
    const c = figs.find((x) => x.id === id);
    return c ? figureBlock(contentFigure(lesson.content.id, c), w) : [];
  });
}

/** 宣言の頭（theorem … := by）の Lean の行 */
function declHead(lesson: Lesson, decl: string): string[] {
  const first = lesson.steps.find((s) => s.proof.decl === decl);
  if (!first) return [];
  const src = lesson.proof.source.split("\n");
  const firstLine = first.proof.range.start.line;
  let head = firstLine - 1;
  while (head > 1 && !/^\s*(theorem|lemma|example)\b/.test(src[head - 1] ?? "")) head--;
  return stepCodeLines(src, head, firstLine - 1).map((t) => t.replace(/\s*--\s*@step\s+\S+/, "")).filter((t) => !/^\s*--/.test(t));
}

/** 式の部品を開いたとき：Lean で証明した部品は、主張と手の一行ずつ（左）⇄ 言葉（右）。そうでない部品は、式（左）⇄ 言葉と図（右） */
/** 導出の段・問いのカード（一段組。読む幅を絞り、一文一行、式は別の行） */
function cardLines(f: FormulaContent, x: FormulaFactor, lesson: Lesson, state: ViewState, width: number): Line[] {
  const w = Math.min(width - 2, 84);
  const out: Line[] = [];
  const sec = (t: string) => out.push([], [{ text: `  ${t}`, color: "#7b818d", bold: true }]);
  const text = (t: string, lead: Seg = { text: "    " }, base: Omit<Seg, "text"> = {}) => out.push(...wrapW([lead, ...paperSegs(t, w - 6, base)], w, "    "));
  const eq = (tex: string) => out.push(...displayMath(tex, state, w).map((l) => [{ text: "    " }, ...l]));
  if (x.role === "question") {
    out.push(...wrapW([{ text: tr("  答え  ", "  Answer  "), color: C.hl, bold: true }, ...paperSegs(x.means, w - stringWidth(tr("  答え  ", "  Answer  ")), { bold: true })], w, " ".repeat(stringWidth(tr("  答え  ", "  Answer  ")))));
    sec(tr("要点", "Key points"));
    for (const p of (x.explain ?? "").split(/\n+/).filter(Boolean)) text(p, { text: tr("    ・", "    • ") });
  } else {
    // 導出の段
    if (x.why) {
      sec(tr("なぜこの段が要るか", "Why this stage is needed"));
      text(x.why);
    }
    if (x.steps?.length) {
      sec(tr("式の変形（一行に一歩）", "Derivation (one step per line)"));
      let n = 0;
      for (const l of x.steps) {
        if (l.say) text(l.say, { text: `  ${String(++n).padStart(2)} `, color: C.hl, bold: true });
        if (l.eq) eq(l.eq);
      }
    }
    if (x.summary) {
      sec(tr("ひとことで", "In one line"));
      text(x.summary, { text: "    → ", color: C.hl, bold: true }, { bold: true });
    }
    if (x.explain) {
      sec(tr("くわしく", "In detail"));
      for (const p of x.explain.split(/\n+/).filter(Boolean)) text(p);
    }
    const figs = figuresById(lesson, x.figureIds, w);
    if (figs.length) {
      sec(tr("数値で確かめる", "Check with numbers"));
      out.push(...figs);
    }
    sec(tr("確かさ", "Certainty"));
    out.push([
      { text: "    " },
      evidencePill(x.evidence),
      { text: "  " },
      {
        text:
          x.evidence === "proved"
            ? tr("Lean で証明した段。手は下の「さらに開く」で一つずつ開ける", "Proved in Lean. Open the steps one by one below")
            : x.evidence === "sampled"
              ? tr("Lean では証明していない。図や数表で、計算した値が合うことを見せる", "Not proved in Lean. Figures and tables show the computed values agree")
              : x.evidence === "definition"
                ? tr("定義（Mathlib の名前につながる）", "Definition (linked to a Mathlib name)")
                : tr("Lean では証明していない（説明のみ）", "Not proved in Lean (explanation only)"),
        color: "#9aa0ab",
      },
    ]);
  }
  // 関係する段・部品・用語・Lean の手は、カードの下に「この段が使うもの」として並び、その場で開ける
  out.push([]);
  return out;
}

function factorPairs(ctx: LensContext, state: ViewState, id: string, lw: number, rw: number): Pair[] | Line[] {
  const { lesson } = ctx;
  const f = pageFormula(lesson, state.stepIndex);
  const x = f ? findFactor(f, id) : undefined;
  if (!x) return [{ leftLabel: "", left: [plain(tr("（部品が見つかりません）", "(part not found)"), { dim: true })], rightLabel: "", right: [] }];
  if (f && (x.role === "step" || x.role === "question")) return cardLines(f, x, lesson, state, lw + rw + 3);
  const words: Line[] = [...wrapW(paperSegs(x.means, rw, { bold: true }), rw)];
  if (x.why) words.push(...wrapW([{ text: tr("なぜ  ", "Why  "), color: C.hl, bold: true }, ...paperSegs(x.why, rw - 6)], rw, "      "));
  // 説明は段落ごとに（空行で区切る）
  if (x.explain) for (const para of x.explain.split(/\n+/)) words.push([], ...wrapW(paperSegs(para, rw), rw));
  const figs = figuresById(lesson, x.figureIds, rw);
  const pairs: Pair[] = [];
  const mathLines = (x.lines ?? []).flatMap((l) => wrapW([{ text: l, color: C.math }], lw, "  "));
  if (x.evidence === "proved") {
    // 行間：途中の式変形と、なぜそうなるかを、Lean の手より先に
    if (mathLines.length || x.explain) pairs.push({ leftLabel: tr("式の変形", "Derivation"), left: mathLines, rightLabel: tr("なぜ", "Why"), right: words });
    for (const d of x.decls ?? []) {
      const part = lesson.content.parts.find((p) => p.decl === d);
      const head = declHead(lesson, d).flatMap((t) => wrapW(leanSegs(t, "done"), lw, "    "));
      const right: Line[] = part ? [...wrapW(paperSegs(part.statement.ja, rw), rw), ...displayMath(part.statement.tex, state, rw)] : [];
      pairs.push({ leftLabel: tr("LEAN で証明した主張", "STATEMENT PROVED IN LEAN"), left: head, rightLabel: pairs.length === 0 ? tr("言葉と式", "Words and formula") : tr("Lean が確かめたこと", "What Lean checked"), right: pairs.length === 0 ? [...words, [], ...right] : right });
      const src = lesson.proof.source.split("\n");
      for (const st of lesson.steps.filter((s) => s.proof.decl === d)) {
        const code = stepCodeLines(src, st.proof.range.start.line, st.proof.range.end.line).map((t) => t.replace(/\s*--\s*@step\s+\S+/, ""));
        const left = code.flatMap((t) => wrapW(leanSegs(t, "current"), lw, "    "));
        const after = st.proof.goalsAfter;
        if (after.length === 0) left.push([{ text: tr("✓ ゴールなし", "✓ No goals"), color: "green", bold: true }]);
        else for (const g of after.slice(0, 2)) left.push(...wrapW([{ text: "⊢ ", color: "#7b818d" }, { text: g.target, color: "#c8d3e6" }], lw, "    "));
        pairs.push({ leftLabel: "", left, rightLabel: "", right: wrapW(paperSegs(st.content.text || st.content.title, rw), rw) });
      }
    }
    if (figs.length) pairs.push({ leftLabel: "", left: [], rightLabel: tr("図", "Figure"), right: figs });
    return pairs;
  }
  const left: Line[] = mathLines.length ? mathLines : wrapW([{ text: x.expr, color: C.math }], lw, "  ");
  const warn: Line[] =
    x.evidence === "definition"
      ? []
      : wrapW([{ text: tr(`⚠ この部品は Lean で証明していません（${evidenceLabel(x.evidence)}）。`, `⚠ This part is not proved in Lean (${evidenceLabel(x.evidence)}). `), color: "#f3cf7a" }, ...(x.evidence === "sampled" ? [{ text: tr("図や数表で、計算した値が式と合うことを見せます。", "Figures and tables show the computed values match the formula."), color: "#9aa0ab" }] : [])], rw);
  pairs.push({ leftLabel: x.evidence === "definition" ? tr("式と Lean の名前", "Formula and Lean name") : tr("式", "Formula"), left: [...left, ...(x.names ?? []).map((n): Line => [{ text: n, color: LENS.lean }])], rightLabel: tr("言葉", "Words"), right: [...warn, ...(warn.length ? [[] as Line] : []), ...words, ...figs] });
  return pairs;
}

/** 式の TeX の中の部品に色を付ける */
export function highlightTex(tex: string, x: FormulaFactor | undefined): string {
  if (!x?.tex || !tex.includes(x.tex)) return tex;
  return tex.replace(x.tex, `\\textcolor{#f5c451}{${x.tex}}`);
}

/** いま光らせる部品：選んでいる行の部品 → 開いているいちばん内側の部品 */
function litFactor(ctx: LensContext, f: FormulaContent, chain: OpenLevel[], cursor: Cursor, stepIndex: number): FormulaFactor | undefined {
  const it = cursor.length === 1 ? null : itemAt(ctx, chain, cursor, stepIndex);
  if (it?.kind === "focus" && it.focus.kind === "factor") return findFactor(f, it.focus.id);
  if (cursor.length === 1) return formulaRows(f)[cursor[0]!];
  for (let i = chain.length - 1; i >= 0; i--) {
    const c = chain[i]!.focus;
    if (c.kind === "factor") return findFactor(f, c.id);
  }
  return undefined;
}

/** 候補の行の左右（左に Lean の名前、右に紙の言葉）。pill は行の頭の札 */
function itemCols(it: LensItem): { pill: Seg; left: string; right: string } {
  if (it.kind === "lesson") return { pill: pill("教材"), left: tr("教材を開く", "Open lesson"), right: it.label };
  const f = it.focus;
  if (f.kind === "def" && it.tag === "用語") return { pill: pill("用語"), left: it.label, right: it.note ?? "" };
  if (f.kind === "def") return { pill: pill("定義"), left: it.note ?? leanNameOfDefinition(DEFINITIONS.find((d) => d.key === f.key)!) ?? "", right: it.label };
  if (f.kind === "name") return { pill: pill(it.tag), left: f.name, right: it.note ?? "" };
  if (f.kind === "tactic") return { pill: pill("タクティク"), left: f.name, right: it.note ?? "" };
  if (f.kind === "goals") return { pill: pill("状態"), left: tr("仮定とゴールの全部", "All hypotheses and goals"), right: tr("前後の差分・読み・なぜ正当か", "Before/after diff, reading, why it is valid") };
  if (f.kind === "factor") return { pill: it.tag === "部品" && it.evidence ? evidencePill(it.evidence) : pill(it.tag), left: it.label, right: it.note ?? "" };
  if (f.kind === "step") return { pill: pill("手"), left: it.label, right: it.note ?? "" };
  return { pill: pill("仮定"), left: it.label, right: it.note ?? "" }; // 仮定（定理の仮定か、前の手で作ったもの）
}

// ---------------------------------------------------------------------------

interface Built {
  lines: Line[];
  /** 選んだ行の位置 */
  selLine: number;
}

/** レンズの画面（高さ height ちょうど。いちばん下に、開いている道筋と、Lean の状態の補助の行） */
export function lensLines(
  ctx: LensContext,
  chain: OpenLevel[],
  cursor: Cursor,
  state: ViewState,
  W: number,
  height: number,
  inspect: boolean,
  /** 別の教材から移ってきたなら、その教材の名前（Esc で戻れることを示す） */
  backTo?: string,
): Line[] {
  const { lesson } = ctx;
  const pg = pageOf(lesson, state.stepIndex);
  const part = lesson.steps[pg.first]!.part;
  const out: Built = { lines: [], selLine: -1 };
  const push = (l: Line, sel = false) => {
    if (sel) out.selLine = out.lines.length;
    out.lines.push(l);
  };

  const formula = pageFormula(lesson, state.stepIndex);
  if (formula) formulaOverview(formula);
  else theoremOverview();

  /** 式のページの全容：式（選んだ部品に色）と、部品の一覧（式の部品 │ 確かさ │ 何を表すか） */
  function formulaOverview(f: FormulaContent) {
    const rows = formulaRows(f);
    const marks: Seg[] = rows.filter((x) => x.role !== "question").map((x) => ({ text: "●", color: x.evidence === "explained" ? "#7b818d" : EVIDENCE_COLOR[x.evidence] }));
    push([pill("式", pg.pages > 1 ? `${tagText("式")} ${pg.page + 1}/${pg.pages}` : tagText("式")), { text: "  " }, { text: f.title, bold: true }, { text: tr("   確かさ ", "   Certainty "), color: "#7b818d" }, ...marks]);
    for (const l of wrapW([{ text: "  " }, ...paperSegs(f.statement.ja, W - 4)], W, "  ")) push(l);
    for (const l of displayMath(highlightTex(f.statement.tex, litFactor(ctx, f, chain, cursor, state.stepIndex)), state, W)) push(l);
    for (const l of figuresById(lesson, f.figureIds, W)) push(l);
    const GUT = 6;
    // 確かさの列の幅：いちばん長い印の札が収まる幅（日本語は 14）
    const MW = Math.max(14, ...(["proved", "sampled", "definition", "explained"] as const).map((e) => stringWidth(evidencePill(e).text) + 1));
    const ew = Math.max(16, Math.floor((W - GUT - MW - 2) * 0.38));
    const mw = W - GUT - MW - ew - 2;
    const rule: Line = [{ text: "─".repeat(W), color: LENS.faint }];
    const nSteps = rows.filter((x) => x.role === "step").length;
    const nQs = rows.filter((x) => x.role === "question").length;
    let qn = 0;
    let pn = 0;
    rows.forEach((x, k) => {
      const prev = rows[k - 1]?.role;
      // 節の見出し：導出（主軸）→ なぜこの式か → 式の部品
      if (x.role !== prev) {
        push([]);
        if (x.role === "step") push([{ text: tr("  導出", "  Derivation"), color: C.hl, bold: true }, { text: tr(`  作り方・定義から、この式まで ${nSteps} 段。Enter で段を開く`, `  ${nSteps} stages from the construction and definitions to this formula. Enter opens a stage`), color: "#7b818d" }]);
        else if (x.role === "question") push([{ text: tr("  なぜこの式か", "  Why this formula"), color: C.hl, bold: true }, { text: tr(`  ${nQs} つの問い。答えは導出の段へつながる`, `  ${nQs} ${nQs === 1 ? "question" : "questions"}. The answers lead to the derivation stages`), color: "#7b818d" }]);
        else {
          push([{ text: " ".repeat(GUT) }, ...fill([{ text: tr("式の部品", "Parts of the formula"), color: "#7b818d", bold: true }], ew), { text: "  " }, ...fill([{ text: tr("確かさ", "Certainty"), color: "#7b818d", bold: true }], MW), { text: tr("何を表すか", "What it means"), color: "#7b818d", bold: true }]);
        }
        push(rule);
      }
      const isOpen = chain[0]?.from === k;
      const selected = sameCursor(cursor, [k]);
      const bg = selected ? LENS.sel : undefined;
      const b = bg ? { bg } : {};
      const strong = selected || isOpen;
      const num = x.role === "step" ? CIRCLED[k] ?? `(${k + 1})` : x.role === "question" ? `Q${++qn}` : String(++pn);
      // 列：導出は「段の名前 │ 確かさ │ 得る式」、問いは「問い │ 一言の答え」、部品は「式 │ 確かさ │ 何を表すか」
      const col1: Seg[] = x.role === "step" ? [{ text: x.title ?? x.expr, color: LENS.paper, bold: true }] : x.role === "question" ? [{ text: x.expr, color: LENS.paper, bold: true }] : [{ text: x.expr, color: C.math, bold: strong }];
      const col3: Seg[] = x.role === "step" ? [{ text: x.expr, color: C.math, bold: strong }] : paperSegs(x.means, mw, { bold: strong });
      const left = wrapW(col1, ew, "  ");
      const right = x.role === "step" ? wrapW(col3, mw, "  ") : wrapW(col3, mw);
      const n = Math.max(left.length, right.length);
      for (let i = 0; i < n; i++) {
        const gut: Seg[] =
          i === 0
            ? [
                { text: selected ? "›" : " ", color: C.hl, bold: true, action: `lens:${k}`, ...b },
                { text: isOpen ? "▾" : "▸", color: C.hl, ...b },
                { text: `${num}`.padEnd(4 - (x.role === "step" ? 1 : 0)), color: selected || x.role !== "part" ? C.hl : "#7b818d", bold: x.role !== "part", ...b },
              ]
            : [{ text: " ".repeat(GUT), action: `lens:${k}`, ...b }];
        const mark: Line = i === 0 && x.role !== "question" ? [evidencePill(x.evidence)] : [];
        push([...gut, ...fill(left[i] ?? [], ew, bg), { text: "  ", ...b }, ...fill(mark, MW, bg), ...fill(right[i] ?? [], mw, bg)], selected && i === 0);
      }
      // なぜの一行は、選んだ行（開いていないとき）の下にだけ出す
      if (selected && !isOpen && x.why && x.role !== "question") for (const l of wrapW([{ text: tr("なぜ ", "Why "), color: "#7b818d" }, ...paperSegs(x.why, W - GUT - 5, { color: "#9aa0ab" })], W - GUT, "     ")) push([{ text: " ".repeat(GUT), action: `lens:${k}` }, ...l]);
      if (isOpen) renderLevel(0, [k]);
    });
  }

  function theoremOverview() {
  // 定理の主張（折り返して読みやすく。数式は画像）
  push([pill("定理", pg.pages > 1 ? `${tagText("定理")} ${pg.page + 1}/${pg.pages}` : tagText("定理")), { text: "  " }, { text: part.title, bold: true }]);
  for (const l of wrapW([{ text: "  " }, ...paperSegs(part.statement.ja, W - 4)], W, "  ")) push(l);
  for (const l of displayMath(part.statement.tex, state, W)) push(l);
  for (const f of partFigures(lesson, part.id)) for (const l of figureBlock(f, W, "  ")) push(l);
  push([]);

  // 対訳の表（全容）
  const GUT = 5;
  const lw = Math.max(24, Math.floor((W - GUT - 3) * 0.46));
  const rw = W - GUT - 3 - lw;
  const rule: Line = [{ text: "─".repeat(W), color: LENS.faint }];
  push([{ text: " ".repeat(GUT) }, ...fill([{ text: "LEAN", color: "#7b818d", bold: true }], lw), { text: " │ ", color: LENS.faint }, { text: tr("紙の証明（省略しない）", "Proof on paper (no steps skipped)"), color: "#7b818d", bold: true }]);
  push(rule);
  const src = lesson.proof.source.split("\n");
  const firstLine = lesson.steps[pg.first]!.proof.range.start.line;
  let head = firstLine - 1;
  while (head > 1 && !/^\s*(theorem|lemma|example)\b/.test(src[head - 1] ?? "")) head--;
  const headCode = stepCodeLines(src, head, firstLine - 1).map((t) => t.replace(/\s*--\s*@step\s+\S+/, ""));
  const headLeft = headCode.flatMap((t) => wrapW(leanSegs(t, "done"), lw, "    "));
  headLeft.forEach((l, i) => push([{ text: " ".repeat(GUT) }, ...fill(l, lw), { text: " │ ", color: LENS.faint }, ...(i === 0 ? [{ text: tr("主張は上", "Statement above"), color: "#7b818d" }] : [])]));
  push(rule);

  for (let k = 0; k < pg.count; k++) {
    const s = lesson.steps[pg.first + k]!;
    const isOpen = chain[0]?.from === k;
    const selected = sameCursor(cursor, [k]);
    const current = s.index === state.stepIndex;
    const bg = selected ? LENS.sel : undefined;
    const start = /^\s*·\s*--/.test(src[s.proof.range.start.line - 2] ?? "") ? s.proof.range.start.line - 1 : s.proof.range.start.line;
    const code = stepCodeLines(src, start, s.proof.range.end.line).map((t) => t.replace(/\s*--\s*@step\s+\S+/, ""));
    const left = code.flatMap((t) => wrapW(leanSegs(t, current || isOpen ? "current" : "done"), lw, "    "));
    const right: Line[] = wrapW([{ text: s.content.title, bold: true, color: current || selected ? C.hl : undefined }], rw);
    if (selected || isOpen) right.push(...wrapW(paperSegs(s.content.text || "", rw), rw));
    const n = Math.max(left.length, right.length);
    for (let i = 0; i < n; i++) {
      const gut: Seg[] =
        i === 0
          ? [
              { text: selected ? "›" : " ", color: C.hl, bold: true, action: `lens:${k}`, ...(bg ? { bg } : {}) },
              { text: `${String(k + 1).padStart(2)} `, color: current ? C.hl : "#7b818d", bold: current, ...(bg ? { bg } : {}) },
              { text: isOpen ? "▾" : " ", color: C.hl, ...(bg ? { bg } : {}) },
            ]
          : [{ text: " ".repeat(GUT), action: `lens:${k}`, ...(bg ? { bg } : {}) }];
      push([...gut, ...fill(left[i] ?? [], lw, bg), { text: " │ ", color: LENS.faint, ...(bg ? { bg } : {}) }, ...fill(right[i] ?? [], rw, bg)], selected && i === 0);
    }
    if (isOpen) renderLevel(0, [k]);
  }
  }

  /** 開いた段 d（chain[d]）のカードを描く。prefix は、その段を開いた行の道筋 */
  function renderLevel(d: number, prefix: Cursor) {
    const level = chain[d]!;
    const rails: Seg[] = [{ text: "  " }];
    for (let j = 0; j <= d; j++) rails.push({ text: "▎", color: LENS.rails[j % LENS.rails.length] }, { text: " " });
    const P = width(rails);
    const iw = W - P;
    const ilw = Math.max(18, Math.floor((iw - 3) * 0.46));
    const irw = iw - 3 - ilw;
    const body = focusPairs(level.focus, ctx, state, ilw, irw, inspect);
    if (body.length > 0 && Array.isArray(body[0])) {
      for (const l of body as Line[]) push([...rails, ...fill(l, iw)]);
    } else {
      for (const p of body as Pair[]) {
        const L = [...label(p.leftLabel).length ? [label(p.leftLabel)] : [], ...p.left];
        const R = [...label(p.rightLabel).length ? [label(p.rightLabel)] : [], ...p.right];
        const n = Math.max(L.length, R.length);
        for (let i = 0; i < n; i++) {
          push([...rails, ...fill(L[i] ?? [], ilw, LENS.leanBg), { text: i === 0 && p.leftLabel && p.rightLabel ? " ⇄ " : "   ", color: "#7b818d", bg: LENS.paperBg }, ...fill(R[i] ?? [], irw, LENS.paperBg)]);
        }
      }
    }
    const items = lensItems(level.focus, ctx, state.stepIndex);
    if (items.length > 0) {
      // 見出しは「この〇〇が使うもの」でそろえる（定理の手・導出の段・部品）
      const fx = level.focus.kind === "factor" ? (() => { const f = pageFormula(lesson, state.stepIndex); return f ? findFactor(f, (level.focus as { id: string }).id) : undefined; })() : undefined;
      const head =
        level.focus.kind === "step"
          ? tr("この一手が使うもの", "Used by this step")
          : fx?.role === "step"
            ? tr("この段が使うもの", "Used by this stage")
            : fx?.role === "question"
              ? tr("この問いの出どころ", "Where this question comes from")
              : fx
                ? tr("この部品が使うもの", "Used by this part")
                : tr("さらに開く", "Open further");
      push([...rails, ...fill([{ text: head, color: "#7b818d", bold: true }], ilw, LENS.leanBg), { text: "   ", bg: LENS.paperBg }, ...fill([{ text: tr("紙では", "On paper"), color: "#7b818d", bold: true }], irw, LENS.paperBg)]);
    }
    items.forEach((it, i) => {
      const path = [...prefix, i];
      const selected = sameCursor(cursor, path);
      const isOpen = chain[d + 1]?.from === i;
      const c = itemCols(it);
      const lbg = selected ? LENS.sel : LENS.leanBg;
      const rbg = selected ? LENS.sel : LENS.paperBg;
      const leftSegs: Line = [
        { text: selected ? "›" : isOpen ? "▾" : " ", color: C.hl, bold: true, action: `lens:${path.join(".")}` },
        { text: " " },
        c.pill,
        { text: " " },
        { text: c.left, color: LENS.lean, bold: isOpen || selected },
      ];
      push([...rails, ...fill(leftSegs, ilw, lbg), { text: " ⇄ ", color: LENS.faint, bg: rbg }, ...fill(paperSegs(c.right, irw, { bold: isOpen }), irw, rbg)], selected);
      if (isOpen) renderLevel(d + 1, path);
    });
    // カードの下の縁
    push([...rails.slice(0, -2), { text: "▎", color: LENS.rails[d % LENS.rails.length] }, { text: "▁".repeat(Math.max(0, iw + 1)), color: LENS.faint }]);
  }

  // 窓：選んだ行が見えるように（上に少し余白）
  const room = Math.max(3, height - 2);
  const start = out.lines.length <= room ? 0 : Math.max(0, Math.min(out.selLine - Math.floor(room / 3), out.lines.length - room));
  const shown = out.lines.slice(start, start + room);
  while (shown.length < room) shown.push([]);

  // 下：開いている道筋と、いまの手の Lean の状態（補助）
  const crumbs = chain.map((c, i) => (c.focus.kind === "step" && (i === 0 || !formula) ? tr(`手 ${c.from + 1}`, `Step ${c.from + 1}`) : c.focus.kind === "step" ? tr(`手 ${pageOf(lesson, c.focus.index).inPage + 1}`, `Step ${pageOf(lesson, c.focus.index).inPage + 1}`) : focusLabel(c.focus, lesson, state.stepIndex)));
  const foot: Line = [
    { text: "── ", color: LENS.faint },
    ...(crumbs.length ? [{ text: crumbs.join(" › "), color: C.accent, bold: true }] : [{ text: tr("全容", "Overview"), color: "#7b818d" }]),
    { text: " " },
    ...(backTo && crumbs.length === 0 ? [{ text: tr(`← Esc で「${backTo}」に戻る `, `← Esc back to "${backTo}" `), color: C.hl }] : []),
  ];
  foot.push({ text: "─".repeat(Math.max(0, W - width(foot))), color: LENS.faint });
  const s = lesson.steps[state.stepIndex]!;
  const targets = (gs: typeof s.proof.goalsBefore) => gs.map((g) => g.target.replace(/\s+/g, " ")).join(" ／ ");
  // 式のページで、選んだ部品に Lean の手が無ければ、そのことだけを出す
  const lit = formula ? litFactor(ctx, formula, chain, cursor, state.stepIndex) : undefined;
  if (formula && lit && !(lit.decls ?? []).includes(s.proof.decl)) {
    const note: Line = [{ text: "Lean  ", color: C.accent, bold: true }, { text: tr(`この部品は「${evidenceLabel(lit.evidence)}」。`, `This part: ${evidenceLabel(lit.evidence)}. `), color: "#9aa0ab" }, { text: lit.evidence === "proved" ? tr("Enter で開くと、その手の前後の状態を出す", "Enter shows the state before and after its steps") : tr("Lean の手は無い", "No Lean steps"), color: "#7b818d" }];
    return [...shown, clipLine(foot, W), clipLine(note, W)].slice(0, height);
  }
  const aux = clipLine(
    [
      { text: "Lean  ", color: C.accent, bold: true },
      { text: tr(`手 ${pg.inPage + 1}  前 `, `Step ${pg.inPage + 1}  before `), color: "#7b818d" },
      { text: `⊢ ${targets(s.proof.goalsBefore)}` },
      { text: tr("  →  後 ", "  →  after "), color: "#7b818d" },
      s.proof.goalsAfter.length === 0 ? { text: tr("✓ 閉じた", "✓ Closed"), color: "green", bold: true } : { text: `⊢ ${targets(s.proof.goalsAfter)}`, color: "green" },
    ],
    W,
  );
  return [...shown, clipLine(foot, W), aux].slice(0, height);
}

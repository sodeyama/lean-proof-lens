/**
 * レンズの画面（学習画面の左）。いちばん上の焦点だけを画面いっぱいに見せ、上にパンくず、下に補助の 1 行（Lean の状態の前後）。
 * 焦点の候補（寄れるもの）は ↑↓ で選び、Enter / → で寄る。Esc / ← で引く。
 */
import { DEFINITIONS } from "../core/definitions.ts";
import { focusLabel, focusStep, leanNameOfDefinition, lensItems, type LensContext, type LensEntry, type LensItem, type LensTag, type NameInfo } from "../core/lens.ts";
import { LEMMA_GLOSS, TACTIC_GLOSS } from "../core/leanGloss.ts";
import { readHyp, readTarget } from "../core/leanReading.ts";
import { pageOf } from "../core/lesson.ts";
import type { ViewState } from "../core/state.ts";
import { clipLine, plain, wrapSegs, type Line, type Seg } from "./lines.tsx";
import { C, displayMath, inline } from "./panes.ts";
import { leanSegs, stepCodeLines, stepStateLines } from "./stage.ts";

const TAG_BG: Record<LensTag, string> = { 手: "green", 補題: "yellow", 定義: "cyan", 仮定: "green", タクティク: "magenta", 状態: "gray", 名前: "white" };

function tagSeg(tag: string, bg: string): Seg {
  return { text: ` ${tag} `, color: "black", bg };
}

function head(text: string): Line {
  return [{ text, bold: true, color: C.accent }];
}

function para(segs: Seg[], width: number, indent = "  "): Line[] {
  return wrapSegs([{ text: indent }, ...segs], width, indent);
}

function infoKindTag(info: NameInfo | undefined, name: string): { tag: string; bg: string } {
  const k = info?.kind;
  if (k === "theorem") return { tag: "補題", bg: "yellow" };
  if (k === "class") return { tag: "クラス（構造の定義）", bg: "cyan" };
  if (k === "structure") return { tag: "構造の定義", bg: "cyan" };
  if (k === "inductive") return { tag: "帰納的な定義", bg: "cyan" };
  if (k === "def") return { tag: "定義", bg: "cyan" };
  return /^[A-Z]/.test(name.split(".").pop()!) ? { tag: "定義", bg: "cyan" } : { tag: "補題", bg: "yellow" };
}

function leanBlock(title: string, text: string, width: number, max = 12): Line[] {
  const out: Line[] = [plain(`  ${title}`, { dim: true })];
  for (const l of text.split("\n").slice(0, max)) out.push(...wrapSegs([{ text: "    " }, { text: l, color: "blue" }], width, "      "));
  return out;
}

function pending(inspect: boolean): Line {
  return plain(inspect ? "  Lean に問い合わせています…（Lean の準備ができていれば数秒）" : "  （Lean への問い合わせが使えません。常駐の Lean が無効です）", { dim: true });
}

/** 焦点の本文（候補の一覧の前） */
function bodyLines(entry: LensEntry, ctx: LensContext, state: ViewState, width: number, inspect: boolean): Line[] {
  const { lesson } = ctx;
  const f = entry.focus;
  const out: Line[] = [];
  switch (f.kind) {
    case "theorem": {
      const pg = pageOf(lesson, state.stepIndex);
      const part = lesson.steps[pg.first]!.part;
      out.push([tagSeg(pg.pages > 1 ? `定理 ${pg.page + 1}/${pg.pages}` : "定理", "blue"), { text: "  " }, { text: part.title, bold: true }]);
      out.push([]);
      out.push(...para(inline(part.statement.ja, width - 4), width));
      out.push(...displayMath(part.statement.tex, state, width));
      for (const n of (part.notes ?? []).slice(0, 2)) out.push(...para([{ text: "※ ", dim: true }, ...inline(n, width - 6, { dim: true })], width));
      break;
    }
    case "step": {
      const s = lesson.steps[f.index]!;
      const src = lesson.proof.source.split("\n");
      const start = /^\s*·\s*--/.test(src[s.proof.range.start.line - 2] ?? "") ? s.proof.range.start.line - 1 : s.proof.range.start.line;
      for (const t of stepCodeLines(src, start, s.proof.range.end.line)) out.push(...wrapSegs([{ text: "  " }, ...leanSegs(t.replace(/\s*--\s*@step\s+\S+/, ""), "current")], width, "      "));
      out.push([]);
      out.push([{ text: "  " }, { text: s.content.title, bold: true, color: C.hl }, ...(lesson.generated ? [{ text: "  AI の説明・未検証", color: C.warn }] : [])]);
      if (s.content.text) out.push(...para(inline(s.content.text, width - 4), width));
      break;
    }
    case "def": {
      const d = DEFINITIONS.find((x) => x.key === f.key);
      if (!d) return [plain("（定義が見つかりません）", { dim: true })];
      out.push([tagSeg("定義", "cyan"), { text: "  " }, { text: d.title, bold: true }]);
      out.push(...para(inline(d.paper, width - 4), width));
      if (d.explain) {
        out.push([]);
        out.push(head("  噛み砕くと"));
        out.push(...para(inline(d.explain, width - 6), width, "    "));
      }
      if (d.examples?.length) out.push(...para([{ text: "例    ", bold: true, color: C.accent }, ...inline(d.examples.slice(0, 2).join("　／　"), width - 12)], width, "        "));
      if (d.nonExamples?.length) out.push(...para([{ text: "反例  ", bold: true, color: C.accent }, ...inline(d.nonExamples.slice(0, 2).join("　／　"), width - 12)], width, "        "));
      out.push([]);
      const main = leanNameOfDefinition(d);
      const info = main ? ctx.infos[main] : undefined;
      out.push([{ text: "  Lean での名前  ", dim: true }, { text: d.lean.join("・"), color: "blue", bold: true }]);
      if (main && info === undefined) out.push(pending(inspect));
      else if (info && info.kind !== "missing") out.push(...leanBlock(info.print ? "Lean（#print）" : "Lean（#check）", info.print ?? info.check, width, 10));
      break;
    }
    case "name": {
      const info = ctx.infos[f.name];
      const t = infoKindTag(info, f.name);
      const gloss = LEMMA_GLOSS[f.name] ?? LEMMA_GLOSS[f.name.split(".").pop()!];
      out.push([tagSeg(t.tag, t.bg), { text: "  " }, { text: f.name, bold: true }, ...(info?.resolved && info.resolved !== f.name ? [{ text: `（${info.resolved}）`, dim: true }] : [])]);
      if (gloss) out.push(...para([{ text: "意味  ", bold: true, color: C.accent }, { text: gloss }], width));
      out.push([]);
      if (info === undefined) out.push(pending(inspect));
      else if (info.kind === "missing") out.push(plain("  Lean で見つかりませんでした（局所の名前か、教材の中だけの名前かもしれません）", { dim: true }));
      else {
        out.push(...leanBlock("Lean（#check）", info.check, width, 6));
        const stmt = /:\s*(.+)$/s.exec(info.check.replace(/\n\s*/g, " "))?.[1];
        if (stmt && (info.kind === "theorem" || info.kind === "other")) out.push(...para([{ text: "読み  ", bold: true, color: C.accent }, { text: readTarget(stmt.replace(/^∀ \{[^}]*\}\s*/, "")), dim: true }], width, "        "));
        if (info.print) {
          out.push([]);
          out.push(...leanBlock("Lean（#print）", info.print, width, 12));
        }
      }
      break;
    }
    case "hyp": {
      out.push([tagSeg("仮定", "green"), { text: "  " }, { text: f.name, bold: true }, { text: " : " }, { text: f.type }]);
      out.push(...para([{ text: readHyp(f.name, f.type), dim: true }], width));
      out.push(...para([{ text: "定理の仮定（証明のはじめから使ってよい）。中に出てくる言葉に寄って、意味を確かめられる。", dim: true }], width));
      break;
    }
    case "tactic": {
      const s = lesson.steps[f.stepIndex]!;
      out.push([tagSeg("タクティク", "magenta"), { text: "  " }, { text: f.name, bold: true }]);
      out.push(...para([{ text: TACTIC_GLOSS[f.name] ?? "" }], width));
      if (s.content.syntax) {
        out.push([]);
        out.push(head("  この一手での読み方"));
        out.push(...para(inline(s.content.syntax, width - 6), width, "    "));
      }
      break;
    }
    case "goals": {
      out.push(...stepStateLines(lesson, { ...state, stepIndex: f.stepIndex }, width, 400));
      break;
    }
  }
  return out;
}

function itemLine(it: LensItem, i: number, selected: boolean, width: number): Line {
  const mark: Seg = { text: selected ? "›" : " ", color: C.accent, bold: true, action: `lens:${i}` };
  if (it.kind === "lesson") return clipLine([mark, { text: " → ", color: "green", action: `lens:${i}` }, { text: it.label, color: "green", inverse: selected }], width);
  return clipLine(
    [mark, { text: " ▸ ", dim: !selected, action: `lens:${i}` }, tagSeg(it.tag, TAG_BG[it.tag]), { text: " " }, { text: it.label, bold: selected, inverse: selected }, ...(it.note ? [{ text: `   ${it.note}`, dim: true }] : [])],
    width,
  );
}

/** 下の補助の 1 行：焦点が見ている一手の、Lean の状態の前後 */
function auxLine(stack: LensEntry[], ctx: LensContext, state: ViewState, width: number): Line {
  const { lesson } = ctx;
  if (stack.length === 1) {
    const pg = pageOf(lesson, state.stepIndex);
    const decl = lesson.steps[pg.first]!.proof.decl;
    const d = lesson.proof.declarations.find((x) => x.name === decl);
    const ok = lesson.proof.report.verified;
    return clipLine(
      [
        { text: "Lean  ", color: C.accent, bold: true },
        { text: ok ? (lesson.generated ? "受理（AI の例）" : "検証済み") : "検証に失敗", color: ok ? "green" : "red" },
        { text: `   ${pg.count} 手`, dim: true },
        ...(d ? [{ text: `   公理：${d.axioms.length ? d.axioms.join(", ") : "なし"}`, dim: true }] : []),
      ],
      width,
    );
  }
  const si = focusStep(stack, state.stepIndex);
  const s = lesson.steps[si]!;
  const pg = pageOf(lesson, si);
  const targets = (gs: typeof s.proof.goalsBefore) => gs.map((g) => g.target.replace(/\s+/g, " ")).join(" ／ ");
  const closed = s.proof.goalsAfter.length === 0;
  return clipLine(
    [
      { text: "Lean  ", color: C.accent, bold: true },
      { text: `手 ${pg.inPage + 1}  `, dim: true },
      { text: "前 ", dim: true },
      { text: `⊢ ${targets(s.proof.goalsBefore)}` },
      { text: "  →  後 ", dim: true },
      closed ? { text: si === pg.last ? "✓ 証明が閉じた" : "✓ この枝は閉じた", color: "green", bold: true } : { text: `⊢ ${targets(s.proof.goalsAfter)}`, color: "green" },
    ],
    width,
  );
}

function itemsHeading(entry: LensEntry): string {
  const k = entry.focus.kind;
  return k === "theorem" ? "証明のあらすじ" : k === "step" ? "この一手が使うもの" : "さらに寄る";
}

/** レンズの画面（高さ height ちょうど。いちばん下に補助の行） */
export function lensLines(ctx: LensContext, stack: LensEntry[], state: ViewState, width: number, height: number, inspect: boolean): Line[] {
  const top = stack.at(-1)!;
  const items = lensItems(top.focus, ctx, state.stepIndex);
  // パンくず（クリックでその段へ）
  const labels = stack.map((e) => focusLabel(e.focus, ctx.lesson, state.stepIndex));
  const from = labels.length > 4 ? labels.length - 3 : 0;
  const crumb: Seg[] = from > 0 ? [{ text: "… › ", dim: true, action: "crumb:0" }] : [];
  labels.slice(from).forEach((l, j) => {
    const i = from + j;
    const last = i === labels.length - 1;
    if (j > 0) crumb.push({ text: " › ", dim: true });
    crumb.push({ text: l.length > 28 && !last ? `${l.slice(0, 27)}…` : l, bold: last, color: last ? C.accent : undefined, dim: !last, action: `crumb:${i}` });
  });
  const headLines: Line[] = [clipLine([...crumb, { text: `   倍率 ${stack.length}`, dim: true }], width), [{ text: "─".repeat(width), dim: true }]];

  const content = bodyLines(top, ctx, state, width, inspect);
  let selLine = -1;
  if (items.length > 0) {
    content.push([]);
    content.push([{ text: itemsHeading(top), bold: true, color: C.accent }, { text: "   Enter で寄る", dim: true }]);
    items.forEach((it, i) => {
      if (i === top.sel) selLine = content.length;
      content.push(itemLine(it, i, i === top.sel, width));
    });
  } else if (top.focus.kind !== "goals" && top.focus.kind !== "tactic") {
    content.push([]);
    content.push(plain("ここから先に寄れるものはありません（Esc で引く）", { dim: true }));
  }

  const room = Math.max(3, height - headLines.length - 2);
  // 候補があれば選んだ行が見えるように、無ければ sel を行のずらしに使う（↑↓・ホイールで送る）
  const start = items.length > 0 ? Math.max(0, Math.min(selLine - room + 2, content.length - room)) : Math.max(0, Math.min(top.sel, content.length - room));
  const shown = content.slice(start, start + room);
  while (shown.length < room) shown.push([]);
  return [...headLines, ...shown, [{ text: "─".repeat(width), dim: true }], auxLine(stack, ctx, state, width)].slice(0, height);
}

/** 本文の行数（候補が無い焦点で、↑↓ で送れる範囲を決める） */
export function lensContentLength(ctx: LensContext, stack: LensEntry[], state: ViewState, width: number, inspect: boolean): number {
  return bodyLines(stack.at(-1)!, ctx, state, width, inspect).length + 2;
}

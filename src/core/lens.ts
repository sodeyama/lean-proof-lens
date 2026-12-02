/**
 * レンズ：定理 → 一手 → その手が使う補題・定義・仮定 → さらにその中の定義、と寄っていく。
 * 焦点（Focus）を積み重ね、いちばん上の焦点を画面いっぱいに見せる。親の段はパンくずの名前だけ。
 *
 * ここは表示にも実行環境にも依存しない。Lean への問い合わせ（#check・#print）の結果は NameInfo として外から渡す。
 */
import { DEFINITIONS, definitionsIn, termsIn, type Definition, localized } from "./definitions.ts";
import { getLang, tr } from "./i18n.ts";
import { glossForCode, lemmaGloss, TACTIC_GLOSS, tacticGloss } from "./leanGloss.ts";
import { findFactor, formulaRows, pageFormula, pageOf } from "./lesson.ts";

const CIRCLED_NUM = "①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳";
import type { Evidence, FormulaFactor, Lesson } from "./types.ts";

export type Focus =
  | { kind: "theorem" }
  | { kind: "step"; index: number }
  | { kind: "def"; key: string }
  | { kind: "name"; name: string }
  | { kind: "hyp"; name: string; type: string; stepIndex: number }
  | { kind: "tactic"; name: string; stepIndex: number }
  | { kind: "goals"; stepIndex: number }
  /** 式の部品（式の lens） */
  | { kind: "factor"; id: string };

/** 寄れるもの（焦点の候補）。lesson は寄るのではなく、その教材を開く */
export type LensItem =
  | { kind: "focus"; focus: Focus; label: string; tag: LensTag; note?: string; evidence?: Evidence }
  | { kind: "lesson"; index: number; label: string };

export type LensTag = "手" | "補題" | "定義" | "仮定" | "タクティク" | "状態" | "名前" | "部品" | "段" | "問い" | "用語";

/** 確かさの印の言葉（いまの言語） */
export function evidenceLabel(e: Evidence): string {
  switch (e) {
    case "proved":
      return tr("Lean で証明", "Proved in Lean");
    case "sampled":
      return tr("数値で確認", "Checked numerically");
    case "definition":
      return tr("定義", "Definition");
    case "explained":
      return tr("説明のみ", "Explanation only");
  }
}

/** 確かさの印の言葉。引くたびに、いまの言語で返す（evidenceLabel と同じ） */
export const EVIDENCE_LABEL: Readonly<Record<Evidence, string>> = {
  get proved() {
    return evidenceLabel("proved");
  },
  get sampled() {
    return evidenceLabel("sampled");
  },
  get definition() {
    return evidenceLabel("definition");
  },
  get explained() {
    return evidenceLabel("explained");
  },
};

export interface LensEntry {
  focus: Focus;
  /** この段で選んでいる候補の番号 */
  sel: number;
}

/** Lean に問い合わせた名前の中身。check は #check @名前、print は #print 名前（定理なら証明の項は捨てる） */
export interface NameInfo {
  resolved: string;
  kind: "theorem" | "def" | "class" | "structure" | "inductive" | "axiom" | "other" | "missing";
  check: string;
  print: string | null;
}

export interface LensContext {
  lessons: Lesson[];
  lesson: Lesson;
  infos: Record<string, NameInfo | undefined>;
}

/** 名前に当たる定義の辞書の項目（IsOpen → 開集合、Metric.ball → 開球） */
export function definitionForName(name: string): Definition | undefined {
  const short = name.split(".").pop()!;
  return DEFINITIONS.find((d) => d.lean.includes(name) || d.lean.some((n) => /[A-Za-z]/.test(n) && (n === short && /^[A-Z]/.test(n))));
}

/** 定義の辞書の項目の、Lean に問い合わせる名前（記号でないもののうち最初） */
export function leanNameOfDefinition(d: Definition): string | undefined {
  return d.lean.find((n) => /^[A-Z][A-Za-z.]*$/.test(n)) ?? d.lean.find((n) => /^[A-Za-z][A-Za-z.]*$/.test(n));
}

const NOT_NAMES = new Set(["Type", "Prop", "Sort", "True", "False", "fun", "let", "have", "show", "from", "by", "at", "with", "only", "Nat", "Int", "Real"]);

/** Lean の式の文字列から、寄る価値のある名前（大文字で始まる名前か、ドットを含む名前）を拾う */
export function namesIn(text: string, self?: string): string[] {
  const out: string[] = [];
  const short = self?.split(".").pop();
  // 束縛された名前（{X : Type u}・(a b : α)・[inst : …]・fun {X} s => の X・s）は拾わない
  const bound = new Set<string>();
  for (const m of text.matchAll(/[{(⦃[]\s*([^:{}()[\]⦃⦄]*?)\s*:/g)) for (const w of m[1]!.split(/\s+/)) bound.add(w);
  for (const m of text.matchAll(/fun\s+([^=]*?)=>/g)) for (const w of m[1]!.replace(/\[[^\]]*\]/g, "").match(/[A-Za-z_][A-Za-z0-9_']*/g) ?? []) bound.add(w); // [LE α] は型クラスで、束縛ではない
  for (const m of text.replace(/--.*$/gm, "").matchAll(/(?<![A-Za-z0-9_'.@])@?([A-Za-z_][A-Za-z0-9_'.]*)/g)) {
    let w = m[1]!.replace(/\.$/, "").replace(/\.(mp|mpr|1|2|symm|trans)$/, "");
    if (/^u_\d+$/.test(w) || w.length === 1 || NOT_NAMES.has(w) || bound.has(w)) continue;
    // 小文字で始まる名前は、upperBounds・le_antisymm のように途中に大文字か _ があるものだけ（束縛変数 s・a・inst を拾わない）
    if (!/^[A-Z]/.test(w) && !w.includes(".") && !/^[a-z][a-z0-9']*[A-Z_]/.test(w)) continue;
    if (/^[a-z][A-Za-z0-9_']*\.[0-9]+$/.test(w) || /^h[A-Za-z0-9_']*\./.test(w)) continue; // h.1、ha.le などの局所の名前
    if (self && (w === self || w === short || w.startsWith(`${self}.`) || self.endsWith(`.${w}`))) continue;
    w = w.replace(/^@/, "");
    if (!out.includes(w)) out.push(w);
  }
  return out;
}

function stepCode(lesson: Lesson, index: number): string {
  const s = lesson.steps[index]!;
  return lesson.proof.source
    .split("\n")
    .slice(s.proof.range.start.line - 1, s.proof.range.end.line)
    .join("\n")
    .replace(/--.*$/gm, "");
}

/** 名前・定義を寄れる候補にする（辞書に定義があれば定義のほうへ） */
function nameOrDefItems(names: string[], defs: Definition[], skipDef?: string): LensItem[] {
  const items: LensItem[] = [];
  const seenDefs = new Set<string>(skipDef ? [skipDef] : []);
  for (const n of names) {
    const d = definitionForName(n);
    if (d) {
      if (seenDefs.has(d.key)) continue;
      seenDefs.add(d.key);
      items.push({ kind: "focus", focus: { kind: "def", key: d.key }, label: localized(d).title, tag: "定義", note: n });
      continue;
    }
    const gloss = lemmaGloss(n);
    items.push({ kind: "focus", focus: { kind: "name", name: n }, label: n, tag: /_/.test(n.split(".").pop()!) ? "補題" : "定義", note: gloss }); // Mathlib の慣習：補題は le_antisymm、定義は upperBounds・IsOpen
  }
  for (const d of defs) {
    if (seenDefs.has(d.key)) continue;
    seenDefs.add(d.key);
    items.push({ kind: "focus", focus: { kind: "def", key: d.key }, label: localized(d).title, tag: "定義" });
  }
  return items;
}

/** その手のコードで使っている仮定と、それを作った手（定理の仮定なら null） */
function hypsUsed(lesson: Lesson, index: number): { name: string; type: string; from: number | null }[] {
  const step = lesson.steps[index]!;
  const code = stepCode(lesson, index);
  const before = step.proof.goalsBefore.flatMap((g) => g.hyps).filter((h) => !h.inaccessible);
  const out: { name: string; type: string; from: number | null }[] = [];
  const pg = pageOf(lesson, index);
  for (const h of before) {
    if (out.some((x) => x.name === h.name)) continue;
    if (!new RegExp(`(?<![A-Za-z0-9_'.])${h.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![A-Za-z0-9_'])`).test(code)) continue;
    // その仮定を作った手：同じ定理の前の手で、後の状態にあって前の状態に無いもの（いちばん近いもの）
    let from: number | null = null;
    for (let t = index - 1; t >= pg.first; t--) {
      const s = lesson.steps[t]!.proof;
      const after = s.goalsAfter.some((g) => g.hyps.some((x) => x.name === h.name));
      const had = s.goalsBefore.some((g) => g.hyps.some((x) => x.name === h.name));
      if (after && !had) {
        from = t;
        break;
      }
    }
    out.push({ name: h.name, type: h.type, from });
  }
  return out;
}

/** いまの焦点から寄れるもの */
export function lensItems(focus: Focus, ctx: LensContext, stepIndex: number): LensItem[] {
  const { lesson, lessons, infos } = ctx;
  switch (focus.kind) {
    case "theorem": {
      const pg = pageOf(lesson, stepIndex);
      return lesson.steps.slice(pg.first, pg.last + 1).map((s, i) => ({
        kind: "focus",
        focus: { kind: "step", index: s.index },
        label: `${i + 1}  ${s.content.title}`,
        tag: "手",
      }));
    }
    case "step": {
      const step = lesson.steps[focus.index]!;
      const code = stepCode(lesson, focus.index);
      const goals = [...step.proof.goalsBefore, ...step.proof.goalsAfter].map((g) => g.pp).join("\n");
      const hyps = hypsUsed(lesson, focus.index);
      const hypNames = new Set([...step.proof.goalsBefore, ...step.proof.goalsAfter].flatMap((g) => g.hyps.map((h) => h.name)));
      const tactics = new Set(glossForCode(code).filter((g) => g.kind === "tactic").map((g) => g.term));
      const names = namesIn(code).filter((n) => !hypNames.has(n) && !TACTIC_GLOSS[n] && !tactics.has(n));
      const items: LensItem[] = nameOrDefItems(names, definitionsIn(`${code}\n${goals}`));
      for (const h of hyps) {
        items.push(
          h.from !== null
            ? { kind: "focus", focus: { kind: "step", index: h.from }, label: `${h.name} : ${h.type}`, tag: "仮定", note: tr(`手 ${pageOf(lesson, h.from).inPage + 1} で得た`, `From step ${pageOf(lesson, h.from).inPage + 1}`) }
            : { kind: "focus", focus: { kind: "hyp", name: h.name, type: h.type, stepIndex: focus.index }, label: `${h.name} : ${h.type}`, tag: "仮定", note: tr("定理の仮定", "Hypothesis of the theorem") },
        );
      }
      for (const t of tactics) items.push({ kind: "focus", focus: { kind: "tactic", name: t, stepIndex: focus.index }, label: t, tag: "タクティク", note: tacticGloss(t) });
      items.push({ kind: "focus", focus: { kind: "goals", stepIndex: focus.index }, label: tr("Lean の状態（仮定とゴールの全部・前後の差分・なぜ正当か）", "Lean state (all hypotheses and goals, before/after diff, why it is valid)"), tag: "状態" });
      return items;
    }
    case "hyp": {
      return nameOrDefItems(namesIn(focus.type), definitionsIn(focus.type));
    }
    case "name": {
      const info = infos[focus.name];
      const items: LensItem[] = [];
      const proving = lessonProving(lessons, focus.name);
      if (proving !== null) items.push({ kind: "lesson", index: proving, label: tr(`教材「${lessons[proving]!.content.title}」でこの定理を一手ずつ証明している`, `The lesson "${lessons[proving]!.content.title}" proves this theorem step by step`) });
      if (!info || info.kind === "missing") return items;
      const text = `${info.check}\n${info.print ?? ""}`;
      return [...items, ...nameOrDefItems(namesIn(text, info.resolved).slice(0, 10), definitionsIn(text))];
    }
    case "def": {
      const d = DEFINITIONS.find((x) => x.key === focus.key);
      if (!d) return [];
      const main = leanNameOfDefinition(d);
      const info = main ? infos[main] : undefined;
      const items: LensItem[] = [];
      if (info && info.kind !== "missing") {
        const text = `${info.check}\n${info.print ?? ""}`;
        items.push(...nameOrDefItems(namesIn(text, info.resolved).slice(0, 8), definitionsIn(text), d.key));
      }
      for (const i of lessonsUsingDefinition(d, lessons).slice(0, 4)) items.push({ kind: "lesson", index: i, label: tr(`この定義を使う教材「${lessons[i]!.content.title}」`, `Lesson using this definition: "${lessons[i]!.content.title}"`) });
      return items;
    }
    case "factor": {
      const f = pageFormula(lesson, stepIndex);
      const x = f ? findFactor(f, focus.id) : undefined;
      if (!x) return [];
      const items: LensItem[] = (x.children ?? []).map((c) => factorItem(c));
      // 関係する段・部品・問い（その場で入れ子に開く）
      const rows = f ? formulaRows(f) : [];
      for (const r of x.refs ?? []) {
        const k = rows.findIndex((y) => y.id === r);
        const y = rows[k];
        if (!y || y.id === x.id) continue;
        const tag = y.role === "step" ? "段" : y.role === "question" ? "問い" : "部品";
        items.push({ kind: "focus", focus: { kind: "factor", id: y.id }, label: y.role === "step" ? `${CIRCLED_NUM[k] ?? ""} ${y.title ?? y.expr}` : y.expr, tag, note: y.role === "step" ? y.expr : y.means, evidence: y.evidence });
      }
      // 説明の文に出てくる用語（定義を開く）
      const prose = [x.means, x.why, x.summary, x.explain, ...(x.steps ?? []).map((l) => l.say ?? "")].filter(Boolean).join("\n");
      // 右の欄には定義の書き出し（一文目）を出す。開くと定義のカード（説明・例・反例・使っている教材）
      for (const d of termsIn(prose)) items.push({ kind: "focus", focus: { kind: "def", key: d.key }, label: localized(d).title, tag: "用語", note: firstSentence(localized(d).paper) });
      // 証明した宣言の手：開くと、その手の前後の状態と、なぜ正当か
      for (const d of x.decls ?? []) {
        lesson.steps
          .filter((st) => st.proof.decl === d)
          .forEach((st, i) => items.push({ kind: "focus", focus: { kind: "step", index: st.index }, label: `${i + 1}  ${st.content.title}`, tag: "手", note: st.content.changed }));
      }
      items.push(...nameOrDefItems(x.names ?? [], []));
      return items;
    }
    case "tactic":
    case "goals":
      return [];
  }
}

/** 文章の一文目（日本語は「。」まで、英語は「. 」まで） */
function firstSentence(text: string): string {
  return (getLang() === "en" ? text.split(/(?<=\.)\s+/) : text.split(/(?<=。)/))[0] ?? text;
}

/** 式の部品を寄れる候補にする */
export function factorItem(x: FormulaFactor): LensItem {
  return { kind: "focus", focus: { kind: "factor", id: x.id }, label: x.expr, tag: "部品", note: x.means, evidence: x.evidence };
}

/** 全容の行の数（定理のページなら手の数、式のページなら部品の数） */
export function overviewCount(lesson: Lesson, stepIndex: number): number {
  const f = pageFormula(lesson, stepIndex);
  return f ? formulaRows(f).length : pageOf(lesson, stepIndex).count;
}

/** 全容の k 行目を選んだときの、いまの手（式の部品で Lean の証明が無ければ undefined） */
export function overviewStep(lesson: Lesson, k: number, stepIndex: number): number | undefined {
  const f = pageFormula(lesson, stepIndex);
  if (!f) return pageOf(lesson, stepIndex).first + k;
  const d = formulaRows(f)[k]?.decls?.[0];
  return d === undefined ? undefined : lesson.steps.find((s) => s.proof.decl === d)?.index;
}

/** いまの手が全容の何行目か（式のページなら、その手の宣言を証明に使う部品の行。無ければ null） */
export function overviewRow(lesson: Lesson, stepIndex: number): number | null {
  const f = pageFormula(lesson, stepIndex);
  if (!f) return pageOf(lesson, stepIndex).inPage;
  const decl = lesson.steps[stepIndex]?.proof.decl;
  const k = formulaRows(f).findIndex((x) => x.decls?.includes(decl ?? ""));
  return k >= 0 ? k : null;
}

/** 名前を一手ずつ証明している教材（無ければ null） */
export function lessonProving(lessons: Lesson[], name: string): number | null {
  const short = name.split(".").pop()!;
  const i = lessons.findIndex((l) => l.proof.declarations.some((d) => d.name === name || d.name.endsWith(`.${name}`) || d.name.endsWith(`.${short}'`)));
  return i >= 0 ? i : null;
}

/** 定義の名前がコードかゴールに出てくる教材 */
export function lessonsUsingDefinition(d: Definition, lessons: Lesson[]): number[] {
  const names = d.lean.filter((n) => /[A-Za-z]/.test(n));
  const symbols = d.lean.filter((n) => !/[A-Za-z]/.test(n) && n !== "≤");
  return lessons.flatMap((l, i) => {
    const code = l.proof.source.replace(/\/-[\s\S]*?-\//g, "").replace(/--.*$/gm, "");
    const text = `${code}\n${l.steps.flatMap((s) => s.proof.goalsBefore.map((g) => g.pp)).join("\n")}`;
    const hit = names.some((n) => new RegExp(`(^|[^A-Za-z0-9_.])${n.replace(/\./g, "\\.")}(?![A-Za-z0-9_])`).test(text)) || symbols.some((n) => text.includes(n));
    // 式のページの用語は、説明の文に出てくるかでも探す
    const prose = d.words?.length ? JSON.stringify(l.content.formulas ?? []).toLowerCase() : "";
    return hit || (d.words ?? []).some((w) => prose.includes(w.toLowerCase())) ? [i] : [];
  });
}

/** パンくずに出す短い名前 */
export function focusLabel(focus: Focus, lesson: Lesson, stepIndex: number): string {
  switch (focus.kind) {
    case "theorem":
      return pageFormula(lesson, stepIndex)?.title ?? lesson.steps[pageOf(lesson, stepIndex).first]!.part.title;
    case "step": {
      const s = lesson.steps[focus.index]!;
      return `${pageOf(lesson, focus.index).inPage + 1} ${s.content.title}`;
    }
    case "def":
      { const d = DEFINITIONS.find((x) => x.key === focus.key); return d ? localized(d).title : focus.key; }
    case "name":
    case "hyp":
    case "tactic":
      return focus.name;
    case "goals":
      return tr("Lean の状態", "Lean state");
    case "factor": {
      const f = pageFormula(lesson, stepIndex);
      return (f && findFactor(f, focus.id)?.expr) ?? focus.id;
    }
  }
}

/** 焦点が見ている一手（下の補助の行に、その手の前後の状態を出す）。定理の段は、いまの手 */
export function focusStep(stack: LensEntry[], stepIndex: number): number {
  for (let i = stack.length - 1; i >= 0; i--) {
    const f = stack[i]!.focus;
    if (f.kind === "step") return f.index;
    if (f.kind === "goals" || f.kind === "tactic" || f.kind === "hyp") return f.stepIndex;
  }
  return stepIndex;
}

/** Lean の #print の出力から種類を読む（定理なら証明の項は捨てる） */
export function parsePrint(resolved: string, check: string, print: string | null): NameInfo {
  const head = (print ?? "").replace(/^(@\[[^\]]*\]\s*|protected\s+|private\s+|noncomputable\s+|nonrec\s+)+/, "").trimStart();
  const word = /^(theorem|def|class|structure|inductive|axiom|abbrev|instance|opaque)\b/.exec(head)?.[1];
  const kind: NameInfo["kind"] =
    word === "theorem" ? "theorem" : word === "def" || word === "abbrev" || word === "opaque" ? "def" : word === "class" ? "class" : word === "structure" ? "structure" : word === "inductive" ? "inductive" : word === "axiom" ? "axiom" : "other";
  let body = print;
  if (kind === "theorem" && body) body = null; // 証明の項は長く、読み物にならない
  if (body) {
    // クラス・構造の #print は、構成子と名前の解決順の節を捨てる（定義の読み物には要らない）
    const lines = body.split("\n");
    const cut = lines.findIndex((l) => /^(constructor:|field notation resolution order:)/.test(l.trim()));
    body = (cut >= 0 ? lines.slice(0, cut) : lines).filter((l) => !/^number of parameters/.test(l.trim())).slice(0, 14).join("\n");
  }
  return { resolved, kind, check, print: body };
}

// ---------------------------------------------------------------------------
// その場で開くレンズ：全容（定理の手の一覧）の行の下に、選んだものを開く。開いたものの中でさらに開く（入れ子）。
// 開いているのは 1 本の鎖だけ（別の手を開くと前の手は閉じる）。

/** 開いている段。from は、その段を開いた行の番号（0 段目は定理の中の手の番号、それより深い段は親の候補の番号） */
export interface OpenLevel {
  focus: Focus;
  from: number;
}

/** 選んでいる行の道筋：[手] か [手, 0 段目の候補, 1 段目の候補, …] */
export type Cursor = number[];

export const sameCursor = (a: Cursor, b: Cursor) => a.length === b.length && a.every((x, i) => x === b[i]);

/** 見えている選べる行を、上から順に */
export function visibleRows(ctx: LensContext, chain: OpenLevel[], stepIndex: number): Cursor[] {
  const count = overviewCount(ctx.lesson, stepIndex);
  const out: Cursor[] = [];
  const rec = (d: number, prefix: Cursor) => {
    const level = chain[d]!;
    lensItems(level.focus, ctx, stepIndex).forEach((_, i) => {
      out.push([...prefix, i]);
      if (chain[d + 1]?.from === i) rec(d + 1, [...prefix, i]);
    });
  };
  for (let k = 0; k < count; k++) {
    out.push([k]);
    if (chain[0]?.from === k) rec(0, [k]);
  }
  return out;
}

/** 道筋の行が指す候補（手の行なら null） */
export function itemAt(ctx: LensContext, chain: OpenLevel[], cursor: Cursor, stepIndex: number): LensItem | null {
  if (cursor.length < 2) return null;
  const level = chain[cursor.length - 2];
  return level ? (lensItems(level.focus, ctx, stepIndex)[cursor.at(-1)!] ?? null) : null;
}

export interface LensMove {
  chain: OpenLevel[];
  cursor: Cursor;
  /** いまの手を移す（教材全体の手の番号） */
  goStep?: number;
  /** 教材を開く */
  openLesson?: number;
}

/** Enter：選んだ行を開く（開いていれば閉じる） */
export function activate(ctx: LensContext, chain: OpenLevel[], cursor: Cursor, stepIndex: number): LensMove {
  const pg = pageOf(ctx.lesson, stepIndex);
  const formula = pageFormula(ctx.lesson, stepIndex);
  if (cursor.length === 1) {
    const k = cursor[0]!;
    if (chain[0]?.from === k) return { chain: [], cursor };
    if (formula) {
      const x = formulaRows(formula)[k];
      if (!x) return { chain, cursor };
      const go = overviewStep(ctx.lesson, k, stepIndex);
      return { chain: [{ focus: { kind: "factor", id: x.id }, from: k }], cursor, ...(go !== undefined ? { goStep: go } : {}) };
    }
    return { chain: [{ focus: { kind: "step", index: pg.first + k }, from: k }], cursor, goStep: pg.first + k };
  }
  const d = cursor.length - 1; // 開く段（chain[d]）
  const it = itemAt(ctx, chain, cursor, stepIndex);
  if (!it) return { chain, cursor };
  if (it.kind === "lesson") return { chain, cursor, openLesson: it.index };
  // 前の手で作った仮定：その手の行へ移って、そちらを開く（式のページでは、手はその場で入れ子に開く）
  if (it.focus.kind === "step" && !formula) {
    const k = it.focus.index - pg.first;
    return { chain: [{ focus: it.focus, from: k }], cursor: [k], goStep: it.focus.index };
  }
  const i = cursor.at(-1)!;
  if (chain[d]?.from === i) return { chain: chain.slice(0, d), cursor };
  const go = it.focus.kind === "step" ? { goStep: it.focus.index } : {};
  return { chain: [...chain.slice(0, d), { focus: it.focus, from: i }], cursor, ...go };
}

/** Esc：いちばん内側を閉じ、それを開いた行を選ぶ。閉じるものが無ければ null */
export function closeInnermost(chain: OpenLevel[], cursor: Cursor): LensMove | null {
  if (chain.length === 0) return null;
  const opener = [cursor[0]!, ...chain.slice(1).map((c) => c.from)].slice(0, chain.length);
  return { chain: chain.slice(0, -1), cursor: opener };
}

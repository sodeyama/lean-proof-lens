/**
 * Lean の抽出器が出す raw 形式（lean/Extract.lean）を、UI が読む ProofData に変換する。
 *
 * ここが Lean 側との境界。抽出方式（自前の InfoTree 走査 → 将来 SubVerso / LSP）や
 * Lean・Mathlib の版を変えても、この変換器だけを直せば UI は壊れない。
 */
import type {
  DeclInfo,
  Goal,
  LeanMessage,
  Pos,
  ProofData,
  ProofStep,
  SourceRange,
  TacticSpan,
  VerificationReport,
} from "./types.ts";

export interface RawTactic {
  kind: string;
  start: Pos;
  end: Pos;
  goalsBefore: Goal[];
  goalsAfter: Goal[];
}

export interface RawExtraction {
  format: "lean-proof-lens/raw-extraction";
  formatVersion: 1;
  leanVersion: string;
  file: string;
  commands: { kind: string; start: Pos; end: Pos }[];
  tactics: RawTactic[];
  messages: LeanMessage[];
  declarations: { name: string; kind: string; axioms: string[] }[];
}

export const STANDARD_AXIOMS = ["propext", "Classical.choice", "Quot.sound"] as const;

/** 構文の入れ物でしかないノード。一手としては数えない */
const CONTAINER_KINDS = new Set([
  "Lean.Parser.Term.byTactic",
  "by",
  "Lean.Parser.Tactic.tacticSeq",
  "Lean.Parser.Tactic.tacticSeq1Indented",
  "Lean.Parser.Tactic.tacticSeqBracketed",
  "Lean.cdot",
  "Lean.cdotTk",
  "null",
  "ident",
]);

export function parseRawExtraction(json: unknown): RawExtraction {
  const r = json as Partial<RawExtraction> | null;
  if (!r || r.format !== "lean-proof-lens/raw-extraction") {
    throw new Error("raw extraction の形式ではありません");
  }
  if (r.formatVersion !== 1) {
    throw new Error(`未対応の raw extraction の版です: ${String(r.formatVersion)}`);
  }
  for (const key of ["commands", "tactics", "messages", "declarations"] as const) {
    if (!Array.isArray(r[key])) throw new Error(`raw extraction に ${key} がありません`);
  }
  return r as RawExtraction;
}

export function comparePos(a: Pos, b: Pos): number {
  return a.line !== b.line ? a.line - b.line : a.col - b.col;
}

export function rangeContains(outer: SourceRange, inner: SourceRange): boolean {
  return comparePos(outer.start, inner.start) <= 0 && comparePos(inner.end, outer.end) <= 0;
}

export function rangeContainsLine(r: SourceRange, line: number): boolean {
  return r.start.line <= line && line <= r.end.line;
}

export interface StepMarker {
  stepId: string;
  /** マーカーのコメントがある行 */
  line: number;
  /** "--" の列 */
  col: number;
}

const MARKER_RE = /^(\s*(?:·\s*)?)--\s*@step\s+([A-Za-z0-9_.\-]+)\s*$/;

export function findStepMarkers(source: string): StepMarker[] {
  const out: StepMarker[] = [];
  source.split("\n").forEach((text, i) => {
    const m = MARKER_RE.exec(text);
    if (m) out.push({ stepId: m[2]!, line: i + 1, col: [...m[1]!].length });
  });
  return out;
}

/** コメントと文字列を空白に置き換える（sorry などの検索用。行と列は保つ） */
export function stripCommentsAndStrings(source: string): string {
  let out = "";
  let i = 0;
  let blockDepth = 0;
  while (i < source.length) {
    const two = source.slice(i, i + 2);
    if (blockDepth > 0) {
      if (two === "/-") { blockDepth++; out += "  "; i += 2; continue; }
      if (two === "-/") { blockDepth--; out += "  "; i += 2; continue; }
      out += source[i] === "\n" ? "\n" : " ";
      i++;
      continue;
    }
    if (two === "/-") { blockDepth = 1; out += "  "; i += 2; continue; }
    if (two === "--") {
      while (i < source.length && source[i] !== "\n") { out += " "; i++; }
      continue;
    }
    if (source[i] === '"') {
      out += " ";
      i++;
      while (i < source.length && source[i] !== '"') {
        if (source[i] === "\\") { out += " "; i++; }
        out += source[i] === "\n" ? "\n" : " ";
        i++;
      }
      out += " ";
      i++;
      continue;
    }
    out += source[i];
    i++;
  }
  return out;
}

const FORBIDDEN_SOURCE = [
  { re: /\bsorry\b/, msg: "ソースに sorry がある" },
  { re: /\badmit\b/, msg: "ソースに admit がある" },
  { re: /^\s*(?:private\s+|protected\s+)?axiom\b/m, msg: "ソースで独自の axiom を宣言している" },
];

interface DeclSpan {
  name: string;
  range: SourceRange;
}

/** 宣言コマンドごとに、名前（theorem の完全名、example なら example@行）を決める */
function declSpans(raw: RawExtraction, source: string): DeclSpan[] {
  const lines = source.split("\n");
  return raw.commands
    .filter((c) => c.kind === "Lean.Parser.Command.declaration")
    .map((c) => {
      const head = lines.slice(c.start.line - 1, c.start.line + 2).join(" ");
      const m = /\b(?:theorem|lemma|def|abbrev|instance)\s+([^\s(:{[⦃]+)/.exec(head);
      let name = `example@${c.start.line}`;
      if (m && !/\bexample\b/.test(head.split(m[0])[0] ?? "")) {
        const short = m[1]!;
        const full = raw.declarations.find((d) => d.name === short || d.name.endsWith(`.${short}`));
        name = full?.name ?? short;
      }
      return { name, range: { start: c.start, end: c.end } };
    });
}

function toSpan(t: RawTactic): SourceRange {
  return { start: t.start, end: t.end };
}

/** 候補の中で、他の候補に含まれないもの（同じ範囲は一つにまとめる） */
function maximal(cands: RawTactic[]): RawTactic[] {
  const uniq: RawTactic[] = [];
  for (const c of cands) {
    if (!uniq.some((u) => comparePos(u.start, c.start) === 0 && comparePos(u.end, c.end) === 0)) uniq.push(c);
  }
  return uniq
    .filter((c) => !uniq.some((d) => d !== c && rangeContains(toSpan(d), toSpan(c))))
    .sort((a, b) => comparePos(a.start, b.start));
}

function buildStep(stepId: string, decl: string, picked: RawTactic[], all: RawTactic[]): ProofStep {
  const first = picked[0]!;
  const last = picked.reduce((acc, t) => (comparePos(t.end, acc.end) > 0 ? t : acc), first);
  const range: SourceRange = { start: first.start, end: last.end };
  // 表示用：この手の中の実際のタクティク（入れ物と、マクロ展開などの入れ子は除く）
  const inner = all.filter((t) => !CONTAINER_KINDS.has(t.kind) && rangeContains(range, toSpan(t)));
  const shown: TacticSpan[] = maximal(inner).map((t) => ({ kind: t.kind, range: toSpan(t) }));
  return {
    stepId,
    decl,
    range,
    tactics: shown,
    goalsBefore: first.goalsBefore,
    goalsAfter: last.goalsAfter,
  };
}

export interface BuildOptions {
  lessonFile: string;
  source: string;
  sourceHash: string;
  mathlibRev: string | null;
  /** マーカーが無い場合、宣言ごとのタクティクから自動で手を作る（AI が作った例など） */
  allowAutoSteps?: boolean;
}

export function buildProofData(raw: RawExtraction, opts: BuildOptions): ProofData {
  const problems: string[] = [];
  const decls = declSpans(raw, opts.source);
  const markers = findStepMarkers(opts.source);
  const steps: ProofStep[] = [];

  const declOf = (p: Pos) => decls.find((d) => comparePos(d.range.start, p) <= 0 && comparePos(p, d.range.end) <= 0);

  if (markers.length > 0) {
    markers.forEach((m, i) => {
      const decl = declOf({ line: m.line, col: m.col });
      if (!decl) {
        problems.push(`@step ${m.stepId}（${m.line} 行）が宣言の外にある`);
        return;
      }
      const next = markers[i + 1];
      const boundary: Pos =
        next && comparePos({ line: next.line, col: next.col }, decl.range.end) <= 0
          ? { line: next.line, col: next.col }
          : decl.range.end;
      const cands = raw.tactics.filter(
        (t) =>
          !CONTAINER_KINDS.has(t.kind) &&
          t.start.line > m.line &&
          comparePos(t.start, boundary) < 0 &&
          comparePos(t.end, boundary) <= 0 &&
          rangeContains(decl.range, toSpan(t)),
      );
      const picked = maximal(cands);
      if (picked.length === 0) {
        problems.push(`@step ${m.stepId} に対応するタクティクがない`);
        return;
      }
      steps.push(buildStep(m.stepId, decl.name, picked, raw.tactics));
    });
    const seen = new Set<string>();
    for (const s of steps) {
      if (seen.has(s.stepId)) problems.push(`stepId ${s.stepId} が重複している`);
      seen.add(s.stepId);
    }
    // 印の付いていないタクティクが無いこと（教材の一手が漏れていないこと）。AI の例では問わない
    for (const t of opts.allowAutoSteps ? [] : raw.tactics) {
      if (CONTAINER_KINDS.has(t.kind)) continue;
      if (!declOf(t.start)) continue;
      if (!steps.some((s) => rangeContains(s.range, toSpan(t)))) {
        problems.push(`${t.start.line} 行のタクティク（${t.kind}）がどの @step にも入っていない`);
      }
    }
  } else if (opts.allowAutoSteps) {
    let n = 0;
    for (const d of decls) {
      const cands = raw.tactics.filter((t) => !CONTAINER_KINDS.has(t.kind) && rangeContains(d.range, toSpan(t)));
      for (const t of maximal(cands)) steps.push(buildStep(`g${++n}`, d.name, [t], raw.tactics));
    }
  } else {
    problems.push("@step の印がない");
  }

  // --- 検証 ---
  for (const msg of raw.messages) {
    if (msg.severity === "error") problems.push(`Lean のエラー（${msg.pos.line} 行）: ${msg.text}`);
    if (msg.severity === "warning" && /sorry/.test(msg.text)) problems.push(`sorry を使っている（${msg.pos.line} 行）`);
  }
  const code = stripCommentsAndStrings(opts.source);
  for (const f of FORBIDDEN_SOURCE) if (f.re.test(code)) problems.push(f.msg);

  let axiomsOk = true;
  const axiomsByDecl: Record<string, string[]> = {};
  for (const d of raw.declarations) {
    axiomsByDecl[d.name] = d.axioms;
    if (d.kind === "axiom") {
      axiomsOk = false;
      problems.push(`独自の axiom ${d.name} を宣言している`);
    }
    const extra = d.axioms.filter((a) => !(STANDARD_AXIOMS as readonly string[]).includes(a));
    if (extra.length > 0) {
      axiomsOk = false;
      problems.push(`${d.name} が標準以外の公理に依存している: ${extra.join(", ")}`);
    }
  }
  // 各宣言の by ブロックが、ゴールを残さず閉じていること
  for (const t of raw.tactics) {
    if (t.kind === "Lean.Parser.Term.byTactic" && t.goalsAfter.length > 0) {
      problems.push(`${t.start.line} 行の証明にゴールが残っている`);
    }
  }
  if (decls.length === 0) problems.push("宣言がない");

  const report: VerificationReport = { verified: problems.length === 0, problems, axiomsOk, axiomsByDecl };
  const declarations: DeclInfo[] = raw.declarations.map((d) => ({
    ...d,
    range: decls.find((s) => s.name === d.name)?.range ?? null,
  }));
  return {
    format: "lean-proof-lens/proof-data",
    formatVersion: 1,
    lessonFile: opts.lessonFile,
    sourceHash: opts.sourceHash,
    leanVersion: raw.leanVersion,
    mathlibRev: opts.mathlibRev,
    source: opts.source,
    steps,
    declarations,
    messages: raw.messages,
    report,
    extractor: "lean-proof-lens/Extract.lean (InfoTree) v1",
  };
}

export function parseProofData(json: unknown): ProofData {
  const p = json as Partial<ProofData> | null;
  if (!p || p.format !== "lean-proof-lens/proof-data" || p.formatVersion !== 1) {
    throw new Error("proof data の形式・版が違います（npm run lean:extract で作り直してください）");
  }
  if (!Array.isArray(p.steps) || typeof p.source !== "string" || !p.report) {
    throw new Error("proof data が壊れています");
  }
  return p as ProofData;
}

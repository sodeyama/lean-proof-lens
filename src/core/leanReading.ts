/**
 * Lean の出力（ゴールや仮定）を、数学の記法と日本語の読みに直す（表示・実行環境に依存しない）。
 * 厳密な構文解析ではなく、教材で出てくる形を中心にした書き換え。直せないところは Lean のまま残す。
 * 画面では「Lean の出力」と並べて出し、こちらは読むための補助であることを示す。
 */

/** Lean の式 → 数学の記法 */
export function leanToMath(expr: string): string {
  let s = expr;
  const rules: [RegExp, string][] = [
    [/Metric\.ball (\S+) (\S+)/g, "B($1, $2)"],
    [/Metric\.closedBall (\S+) (\S+)/g, "B̄($1, $2)"],
    [/\bball (\S+) (\S+)/g, "B($1, $2)"],
    [/\bdist (\S+) (\S+)/g, "d($1, $2)"],
    [/(\S+) ⁻¹' (\S+)/g, "$1⁻¹($2)"],
    [/(\S+) '' (\S+)/g, "$1($2)"],
    [/Set\.Ico (\S+) (\S+)/g, "[$1, $2)"],
    [/Set\.univ/g, "全体集合"],
    [/Set (\S+)/g, "𝒫($1)"],
    [/¬(\S+) ∈ /g, "$1 ∉ "],
    [/\bfun (\w+) => /g, "$1 ↦ "],
    [/ℝ/g, "ℝ"],
  ];
  for (const [re, to] of rules) s = s.replace(re, to);
  return s;
}

const PRED: [RegExp, (m: RegExpExecArray) => string][] = [
  [/^IsOpen (.+)$/, (m) => `${leanToMath(unparen(m[1]!))} は開集合`],
  [/^IsClosed (.+)$/, (m) => `${leanToMath(unparen(m[1]!))} は閉集合`],
  [/^IsCompact (.+)$/, (m) => `${leanToMath(unparen(m[1]!))} はコンパクト`],
  [/^IsConnected (.+)$/, (m) => `${leanToMath(unparen(m[1]!))} は連結`],
  [/^Continuous (.+)$/, (m) => `${leanToMath(unparen(m[1]!))} は連続`],
  [/^Function\.Injective (.+)$/, (m) => `${leanToMath(unparen(m[1]!))} は単射`],
  [/^Function\.Surjective (.+)$/, (m) => `${leanToMath(unparen(m[1]!))} は全射`],
  [/^Function\.Bijective (.+)$/, (m) => `${leanToMath(unparen(m[1]!))} は全単射`],
  [/^Even (.+)$/, (m) => `${leanToMath(unparen(m[1]!))} は偶数`],
  [/^False$/, () => "矛盾（ここまでの仮定から矛盾を導けばよい）"],
  [/^True$/, () => "真（すでに成り立っている）"],
];

function unparen(s: string): string {
  const t = s.trim();
  return t.startsWith("(") && t.endsWith(")") ? t.slice(1, -1) : t;
}

/** 示すこと（ゴールの ⊢ の右）を日本語で読む */
export function readTarget(target: string): string {
  const t = target.trim();
  for (const [re, f] of PRED) {
    const m = re.exec(t);
    if (m) return f(m);
  }
  // ∀ y ∈ S, P / ∃ ε > 0, P / ∀ x, P などの頭を読む
  const forallIn = /^∀ (\S+) ∈ ([^,]+), (.+)$/.exec(t);
  if (forallIn) return `${leanToMath(forallIn[2]!)} のすべての元 ${forallIn[1]} について、${readTarget(forallIn[3]!)}`;
  const forall = /^∀ \(?([^:,)]+?)(?: : [^,)]+)?\)?, (.+)$/.exec(t);
  if (forall) return `すべての ${forall[1]!.trim()} について、${readTarget(forall[2]!)}`;
  const existsPos = /^∃ (\S+) > 0, (.+)$/.exec(t);
  if (existsPos) return `ある ${existsPos[1]} > 0 があって、${readTarget(existsPos[2]!)}`;
  const exists = /^∃ \(?([^:,)]+?)(?: : [^,)]+)?\)?, (.+)$/.exec(t);
  if (exists) return `ある ${exists[1]!.trim()} があって、${readTarget(exists[2]!)}`;
  const iff = splitTop(t, " ↔ ");
  if (iff) return `「${readTarget(iff[0])}」と「${readTarget(iff[1])}」は同値`;
  const imp = splitTop(t, " → ");
  if (imp) return `${readTarget(imp[0])} ならば、${readTarget(imp[1])}`;
  const and = splitTop(t, " ∧ ");
  if (and) return `${readTarget(and[0])} かつ ${readTarget(and[1])}`;
  const or = splitTop(t, " ∨ ");
  if (or) return `${readTarget(or[0])} または ${readTarget(or[1])}`;
  return leanToMath(t);
}

/** 括弧の外にある最初の区切りで二つに分ける */
function splitTop(s: string, sep: string): [string, string] | null {
  let depth = 0;
  for (let i = 0; i + sep.length <= s.length; i++) {
    const c = s[i]!;
    if ("([{⟨".includes(c)) depth++;
    else if (")]}⟩".includes(c)) depth--;
    else if (depth === 0 && s.startsWith(sep, i)) return [s.slice(0, i), s.slice(i + sep.length)];
  }
  return null;
}

/** 仮定（名前 : 型）を日本語で読む。読む必要のないもの（型の宣言など）は短く */
export function readHyp(name: string, type: string): string {
  const t = type.trim();
  if (/^Type\*?( u_\d+)?$|^Type$/.test(t)) return `${name} は（要素の）型。集合 ${name} のように読む`;
  const inst = /^(TopologicalSpace|MetricSpace|PseudoMetricSpace|NormedAddCommGroup|NormedSpace .+|Field|PartialOrder|Preorder|LinearOrder) (.+)$/.exec(t);
  if (inst) {
    const what: Record<string, string> = {
      TopologicalSpace: "位相空間",
      MetricSpace: "距離空間",
      PseudoMetricSpace: "擬距離空間",
      NormedAddCommGroup: "ノルム空間（ノルムをもつ加法群）",
      Field: "体",
      PartialOrder: "半順序集合",
      Preorder: "前順序集合",
      LinearOrder: "全順序集合",
    };
    const k = inst[1]!.split(" ")[0]!;
    return `${inst[2]} は${what[k] ?? k}（Lean が自動で使う構造。名前 ${name} は気にしなくてよい）`;
  }
  if (t === "ℝ") return `${name} は実数`;
  if (t === "ℕ") return `${name} は自然数`;
  if (t === "ℤ") return `${name} は整数`;
  if (/^Set /.test(t)) return `${name} は ${t.slice(4)} の部分集合`;
  if (/^[A-Za-zα-ω]+$/.test(t)) return `${name} は ${t} の元`;
  return `${name}：${readTarget(t)}`;
}

/** Lean が自動で付けた名前（x_1、h✝ など）かどうか */
export function isAutoName(name: string): boolean {
  return /_\d+$|✝/.test(name);
}

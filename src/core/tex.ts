/**
 * TeX → Unicode の簡易変換（端末表示用）。
 * Web 版では KaTeX で TeX をそのまま描く。ここは教材で使う範囲の記号だけを扱い、
 * 知らない命令は元の表記のまま残す（勝手に意味を変えない）。
 */

const SYMBOLS: Record<string, string> = {
  cup: "∪", cap: "∩", bigcup: "⋃", bigcap: "⋂", setminus: "∖",
  subseteq: "⊆", subset: "⊂", supseteq: "⊇", supset: "⊃",
  in: "∈", notin: "∉", ni: "∋", emptyset: "∅", varnothing: "∅",
  forall: "∀", exists: "∃", nexists: "∄",
  iff: "⟺", Leftrightarrow: "⟺", leftrightarrow: "↔", Rightarrow: "⇒", implies: "⇒", Leftarrow: "⇐",
  to: "→", rightarrow: "→", leftarrow: "←", mapsto: "↦",
  lnot: "¬", neg: "¬", land: "∧", wedge: "∧", lor: "∨", vee: "∨", bot: "⊥", top: "⊤",
  le: "≤", leq: "≤", ge: "≥", geq: "≥", lt: "<", gt: ">", ne: "≠", neq: "≠",
  approx: "≈", equiv: "≡", sim: "∼", propto: "∝", "|": "‖", Vert: "‖",
  cdot: "·", times: "×", div: "÷", pm: "±", infty: "∞", circ: "∘",
  sum: "∑", prod: "∏", int: "∫", partial: "∂", nabla: "∇", sqrt: "√",
  leadsto: "⇝", longrightarrow: "⟶", Longrightarrow: "⟹", vdash: "⊢", models: "⊨", coloneqq: "≔", triangleq: "≜",
  ldots: "…", dots: "…", cdots: "⋯", mid: "∣", vert: "|", colon: ":",
  langle: "⟨", rangle: "⟩", lfloor: "⌊", rfloor: "⌋", lceil: "⌈", rceil: "⌉",
  alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", varepsilon: "ε",
  zeta: "ζ", eta: "η", theta: "θ", lambda: "λ", mu: "μ", nu: "ν", xi: "ξ",
  pi: "π", rho: "ρ", sigma: "σ", tau: "τ", phi: "φ", varphi: "φ", chi: "χ",
  psi: "ψ", omega: "ω", Gamma: "Γ", Delta: "Δ", Theta: "Θ", Lambda: "Λ",
  Sigma: "Σ", Phi: "Φ", Psi: "Ψ", Omega: "Ω",
  quad: "\u2003", qquad: "\u2003\u2003", ",": " ", ";": " ", ":": " ", "!": "", " ": " ",
  "{": "{", "}": "}", "%": "%", "&": "&", "#": "#", _: "_",
};

/** 前後に空白を置く記号（二項演算・関係） */
const SPACED = new Set([
  "cup", "cap", "setminus", "subseteq", "subset", "supseteq", "supset", "in", "notin", "ni",
  "iff", "Leftrightarrow", "leftrightarrow", "Rightarrow", "implies", "Leftarrow", "to", "rightarrow",
  "leftarrow", "mapsto", "land", "wedge", "lor", "vee", "le", "leq", "ge", "geq", "lt", "gt", "ne", "neq",
  "approx", "equiv", "sim", "times", "div", "pm", "circ", "mid", "leadsto", "longrightarrow", "Longrightarrow", "vdash", "models", "coloneqq",
]);

const BLACKBOARD: Record<string, string> = { R: "ℝ", N: "ℕ", Z: "ℤ", Q: "ℚ", C: "ℂ", P: "ℙ", E: "𝔼" };
const CALLIGRAPHIC: Record<string, string> = {
  A: "𝒜", B: "ℬ", C: "𝒞", D: "𝒟", E: "ℰ", F: "ℱ", G: "𝒢", H: "ℋ", L: "ℒ", M: "ℳ",
  N: "𝒩", O: "𝒪", P: "𝒫", S: "𝒮", T: "𝒯", U: "𝒰", X: "𝒳",
};

const SUP: Record<string, string> = {
  "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹",
  "+": "⁺", "-": "⁻", "=": "⁼", "(": "⁽", ")": "⁾", c: "ᶜ", n: "ⁿ", i: "ⁱ", T: "ᵀ", k: "ᵏ", "*": "*",
};
const SUB: Record<string, string> = {
  "0": "₀", "1": "₁", "2": "₂", "3": "₃", "4": "₄", "5": "₅", "6": "₆", "7": "₇", "8": "₈", "9": "₉",
  "+": "₊", "-": "₋", "=": "₌", "(": "₍", ")": "₎", i: "ᵢ", j: "ⱼ", k: "ₖ", n: "ₙ", m: "ₘ", x: "ₓ",
};

/** {…} を一つ読む。返り値は [中身, 次の位置] */
function readGroup(s: string, i: number): [string, number] {
  while (s[i] === " ") i++;
  if (s[i] === "{") {
    let depth = 1;
    let j = i + 1;
    while (j < s.length && depth > 0) {
      if (s[j] === "\\") { j += 2; continue; }
      if (s[j] === "{") depth++;
      else if (s[j] === "}") depth--;
      j++;
    }
    return [s.slice(i + 1, j - 1), j];
  }
  if (s[i] === "\\") {
    const m = /^\\([A-Za-z]+|.)/.exec(s.slice(i));
    if (m) return [m[0], i + m[0].length];
  }
  return [s[i] ?? "", i + 1];
}

function script(text: string, table: Record<string, string>, mark: string): string {
  const chars = [...text];
  if (chars.length > 0 && chars.every((c) => table[c] !== undefined)) return chars.map((c) => table[c]).join("");
  return chars.length === 1 ? `${mark}${text}` : `${mark}(${text})`;
}

export function texToUnicode(tex: string): string {
  // 行列は一行に：\begin{pmatrix}a & b\\ c & d\end{pmatrix} → (a b; c d)
  tex = tex.replace(/\\begin\{([pbvB]?matrix)\}([\s\S]*?)\\end\{\1\}/g, (_m, env: string, body: string) => {
    const [l, r] = env === "bmatrix" ? ["[", "]"] : env === "vmatrix" ? ["|", "|"] : env === "matrix" ? ["", ""] : ["(", ")"];
    const rows = body.split(/\\\\/).map((row) => row.split("&").map((c) => c.trim()).join(" ")).filter(Boolean);
    return `${l}${rows.join("; ")}${r}`;
  });
  let out = "";
  let i = 0;
  while (i < tex.length) {
    const c = tex[i]!;
    if (c === "\\") {
      const m = /^\\([A-Za-z]+|.)/.exec(tex.slice(i));
      if (!m) { out += c; i++; continue; }
      const name = m[1]!;
      i += m[0].length;
      // 命令語の直後の空白は TeX と同じく読み飛ばす
      if (/^[A-Za-z]+$/.test(name)) while (tex[i] === " ") i++;
      if (name === "text" || name === "mathrm" || name === "operatorname" || name === "textrm" || name === "mathit" || name === "textbf" || name === "mathbf") {
        const [g, j] = readGroup(tex, i);
        out += name === "text" || name === "textrm" ? g : texToUnicode(g);
        i = j;
      } else if (name === "mathbb") {
        const [g, j] = readGroup(tex, i);
        out += [...g].map((ch) => BLACKBOARD[ch] ?? ch).join("");
        i = j;
      } else if (name === "mathcal") {
        const [g, j] = readGroup(tex, i);
        out += [...g].map((ch) => CALLIGRAPHIC[ch] ?? ch).join("");
        i = j;
      } else if (name === "textcolor" || name === "colorbox") {
        // 色は文字では出せない：色の引数は捨てて、中身だけ
        const [, j] = readGroup(tex, i);
        const [g, k] = readGroup(tex, j);
        out += texToUnicode(g);
        i = k;
      } else if (name === "color") {
        const [, j] = readGroup(tex, i);
        i = j;
      } else if (name === "frac" || name === "tfrac" || name === "dfrac") {
        const [a, j] = readGroup(tex, i);
        const [b, k] = readGroup(tex, j);
        const wrap = (x: string) => (/^[\w.]+$/u.test(x) ? x : `(${x})`);
        out += `${wrap(texToUnicode(a))}/${wrap(texToUnicode(b))}`;
        i = k;
      } else if (name === "bar" || name === "overline") {
        const [g, j] = readGroup(tex, i);
        out += [...texToUnicode(g)].map((ch) => ch + "̄").join("");
        i = j;
      } else if (name === "hat") {
        const [g, j] = readGroup(tex, i);
        out += texToUnicode(g) + "̂";
        i = j;
      } else if (name === "left" || name === "right" || name === "big" || name === "Big" || name === "bigg" || name === "Bigg" || name === "displaystyle") {
        // 大きさの指定は捨てる
      } else if (/^(exp|log|ln|sin|cos|tan|det|tr|min|max|sup|inf|lim|arg|dim|ker|deg|Pr)$/.test(name)) {
        out += name; // 関数名はそのまま（後ろに括弧が続く）
      } else if (SYMBOLS[name] !== undefined) {
        out += SPACED.has(name) ? ` ${SYMBOLS[name]} ` : SYMBOLS[name];
      } else {
        out += `${m[0]} `;
      }
      continue;
    }
    if (c === "^" || c === "_") {
      const [g, j] = readGroup(tex, i + 1);
      const inner = texToUnicode(g);
      if (c === "^" && (inner === "⊤" || inner === "T")) { out += "ᵀ"; i = j; continue; } // 転置
      out += c === "^" ? script(inner, SUP, "^") : script(inner, SUB, "_");
      i = j;
      continue;
    }
    if (c === "{" || c === "}") { i++; continue; }
    if (c === "~") { out += " "; i++; continue; }
    out += c;
    i++;
  }
  return out
    .replace(/ +/g, " ")
    .replace(/\( /g, "(")
    .replace(/ \)/g, ")")
    .replace(/\u2003/g, "  ")
    .trim();
}

export interface InlineSegment {
  kind: "text" | "math";
  text: string;
  /** 数式のときの元の TeX（画像で描くときに使う） */
  tex?: string;
}

/** "文 $x \in A$ 文" を文と数式の断片に分ける（数式は Unicode に変換済み） */
export function splitInlineMath(s: string): InlineSegment[] {
  const out: InlineSegment[] = [];
  const re = /\$([^$]+)\$/g;
  let last = 0;
  for (let m = re.exec(s); m; m = re.exec(s)) {
    if (m.index > last) out.push({ kind: "text", text: s.slice(last, m.index) });
    out.push({ kind: "math", text: texToUnicode(m[1]!), tex: m[1]! });
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push({ kind: "text", text: s.slice(last) });
  return out;
}

export function inlineToPlain(s: string): string {
  return splitInlineMath(s).map((x) => x.text).join("");
}

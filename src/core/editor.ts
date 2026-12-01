/**
 * 練習用の小さなテキスト編集（純粋。端末でも Web でも使う）。
 * Lean の記号は VS Code の Lean と同じく「\ ＋ 名前」で入れる（\in → ∈、\and → ∧ …）。
 * 名前の後に空白や記号を打った時点で置き換える。
 */

export interface EditorState {
  lines: string[];
  row: number;
  col: number;
}

export function editorFrom(text: string): EditorState {
  const lines = text.split("\n");
  const row = lines.length - 1;
  return { lines, row, col: [...lines[row]!].length };
}

export function editorText(e: EditorState): string {
  return e.lines.join("\n");
}

/** Lean の入力の省略形（よく使うものだけ） */
export const ABBREVIATIONS: Record<string, string> = {
  in: "∈", notin: "∉", nin: "∉", and: "∧", or: "∨", not: "¬", neg: "¬", n: "¬",
  to: "→", r: "→", imp: "→", l: "←", iff: "↔", lr: "↔", forall: "∀", all: "∀", fo: "∀", exists: "∃", ex: "∃",
  sub: "⊆", subseteq: "⊆", ss: "⊆", ssub: "⊂", cup: "∪", un: "∪", union: "∪", cap: "∩", inter: "∩", i: "∩",
  compl: "ᶜ", "^c": "ᶜ", c: "ᶜ", empty: "∅", emptyset: "∅", fun: "λ", lam: "λ", "<": "⟨", ">": "⟩",
  le: "≤", ge: "≥", ne: "≠", ".": "·", cdot: "·", x: "×", times: "×", vdash: "⊢", inv: "⁻¹",
  a: "α", alpha: "α", b: "β", beta: "β", g: "γ", e: "ε", eps: "ε", d: "δ", s: "σ", t: "τ",
  R: "ℝ", N: "ℕ", Z: "ℤ", Q: "ℚ", "1": "₁", "2": "₂", "0": "₀",
};

const ABBR_TAIL = /\\([A-Za-z]+|\^c|[<>.0-9])$/;
/** 打った瞬間に置き換える 1 文字の名前 */
const IMMEDIATE = /^[<>.0-9]$/;

function chars(s: string): string[] {
  return [...s];
}

/** カーソルの直前が「\名前」なら記号に置き換える */
function expandAbbrev(e: EditorState): EditorState {
  const line = e.lines[e.row]!;
  const cs = chars(line);
  const before = cs.slice(0, e.col).join("");
  const m = ABBR_TAIL.exec(before);
  if (!m) return e;
  const sym = ABBREVIATIONS[m[1]!];
  if (sym === undefined) return e;
  const head = before.slice(0, before.length - m[0].length);
  const lines = [...e.lines];
  lines[e.row] = head + sym + cs.slice(e.col).join("");
  return { lines, row: e.row, col: chars(head).length + chars(sym).length };
}

export function insertText(e: EditorState, text: string): EditorState {
  let s = e;
  for (const ch of chars(text)) {
    if (ch === "\r") continue;
    if (ch === "\n") {
      s = newline(s);
      continue;
    }
    // 名前の続きにならない文字を打ったら、直前の「\名前」を記号にする
    if (!/[A-Za-z\\^]/.test(ch)) s = expandAbbrev(s);
    const cs = chars(s.lines[s.row]!);
    cs.splice(s.col, 0, ch);
    const lines = [...s.lines];
    lines[s.row] = cs.join("");
    s = { lines, row: s.row, col: s.col + 1 };
    // \< \> \. \1 などはすぐ置き換える
    if (IMMEDIATE.test(ch) && chars(s.lines[s.row]!)[s.col - 2] === "\\") s = expandAbbrev(s);
  }
  return s;
}

/** カーソルの直前の「\名前」をいま置き換える（Enter・Tab・検査の前） */
export function flushAbbrev(e: EditorState): EditorState {
  return expandAbbrev(e);
}

/** 改行。今の行と同じ字下げを付け、「· 」で始まる行の次はその中身の深さにする */
export function newline(e: EditorState): EditorState {
  const s = expandAbbrev(e);
  const cs = chars(s.lines[s.row]!);
  const head = cs.slice(0, s.col).join("");
  const tail = cs.slice(s.col).join("");
  const indent = /^(\s*)/.exec(head)![1]!;
  const deeper = /^\s*·\s/.test(head) ? `${indent}  ` : indent;
  const lines = [...s.lines];
  lines.splice(s.row, 1, head.replace(/\s+$/, ""), deeper + tail);
  return { lines, row: s.row + 1, col: chars(deeper).length };
}

export function backspace(e: EditorState): EditorState {
  if (e.col > 0) {
    const cs = chars(e.lines[e.row]!);
    // 字下げの中なら 2 つずつ消す
    const head = cs.slice(0, e.col).join("");
    const n = /^ +$/.test(head) && e.col >= 2 && e.col % 2 === 0 ? 2 : 1;
    cs.splice(e.col - n, n);
    const lines = [...e.lines];
    lines[e.row] = cs.join("");
    return { lines, row: e.row, col: e.col - n };
  }
  if (e.row === 0) return e;
  const lines = [...e.lines];
  const prev = lines[e.row - 1]!;
  lines.splice(e.row - 1, 2, prev + lines[e.row]!);
  return { lines, row: e.row - 1, col: chars(prev).length };
}

export function move(e: EditorState, dir: "up" | "down" | "left" | "right" | "home" | "end"): EditorState {
  const len = (r: number) => chars(e.lines[r]!).length;
  switch (dir) {
    case "left":
      return e.col > 0 ? { ...e, col: e.col - 1 } : e.row > 0 ? { ...e, row: e.row - 1, col: len(e.row - 1) } : e;
    case "right":
      return e.col < len(e.row) ? { ...e, col: e.col + 1 } : e.row < e.lines.length - 1 ? { ...e, row: e.row + 1, col: 0 } : e;
    case "up":
      return e.row > 0 ? { ...e, row: e.row - 1, col: Math.min(e.col, len(e.row - 1)) } : e;
    case "down":
      return e.row < e.lines.length - 1 ? { ...e, row: e.row + 1, col: Math.min(e.col, len(e.row + 1)) } : e;
    case "home":
      return { ...e, col: 0 };
    case "end":
      return { ...e, col: len(e.row) };
  }
}

/**
 * Lean を読みやすくするための小さな辞書と、行の色分け（表示・実行環境に依存しない）。
 * - タクティクと補題名の意味（短い日本語）。教材で使うものを中心に。知らないものは何も出さない。
 * - 行をトークンに分け、キーワード・タクティク・コメント・記号の種類を付ける（色は表示側が決める）。
 */

export const TACTIC_GLOSS: Record<string, string> = {
  intro: "→ の左側や ∀ の変数を受け取って名前を付ける",
  intros: "受け取れるものを全部受け取る",
  rintro: "受け取りながら、∧ や ∃ をその場で分解する",
  exact: "「ゴールの証明はちょうどこれ」と渡して閉じる",
  apply: "結論がゴールに合う定理を当て、その前提を新しいゴールにする（後ろ向き）",
  refine: "穴（?_）を残して証明の形を渡す。穴が新しいゴールになる",
  constructor: "∧ や ↔ のゴールを二つに割る",
  left: "∨ のゴールの左側を示すと決める",
  right: "∨ のゴールの右側を示すと決める",
  rcases: "仮定を分解する（∧ は ⟨a, b⟩、∨ は a | b で場合分け）",
  obtain: "∧ や ∃ の仮定から中身を取り出して名前を付ける",
  cases: "仮定や値で場合分けする",
  use: "∃ のゴールに証拠を出す",
  exists: "∃ のゴールに証拠を出す",
  ext: "集合（や関数）の等号を「要素ごとに同値」に言い換える",
  funext: "関数の等号を「すべての点で値が等しい」に言い換える",
  rw: "等式・同値で書き換える（左辺 → 右辺。← で逆向き）",
  simp: "簡単化の規則で式を整理する（何を使ったかが見えにくい）",
  "simp only": "名指しした補題だけで書き換える",
  calc: "等式・不等式を一歩ずつつないで示す",
  ring: "足し算・掛け算の法則だけで示せる等式を確かめる",
  linarith: "一次の不等式を仮定から組み合わせて示す",
  norm_num: "数の計算を確かめる",
  by_cases: "命題が成り立つか成り立たないかで場合分けする（排中律）",
  by_contra: "結論の否定を仮定して矛盾を導く（背理法）",
  contradiction: "仮定どうしの矛盾で閉じる",
  absurd: "P と ¬P から何でも示す",
  have: "途中の結論に名前を付けて示しておく",
  show: "ゴールを、定義上同じ別の形で書き直す",
  unfold: "定義を展開する",
  induction: "帰納法で場合に分ける",
  "induction'": "帰納法で、0 の場合と k + 1 の場合（仮定つき）に分ける",
  trivial: "明らかなゴールを閉じる",
  rfl: "両辺が定義上同じことで閉じる",
  push_neg: "否定を内側へ押し込む（¬∀ を ∃¬ にするなど）",
  specialize: "∀ の仮定に値を当てて具体的にする",
  assumption: "仮定の中にゴールそのものがあれば閉じる",
};

export const LEMMA_GLOSS: Record<string, string> = {
  mem_compl_iff: "x ∈ Aᶜ ↔ x ∉ A",
  mem_union: "x ∈ A ∪ B ↔ x ∈ A ∨ x ∈ B",
  mem_inter_iff: "x ∈ A ∩ B ↔ x ∈ A ∧ x ∈ B",
  "Set.mem_Ico": "x ∈ [a, b) ↔ a ≤ x ∧ x < b",
  "Set.mem_setOf_eq": "x ∈ {y | P y} は P x のこと",
  "Set.mem_image": "y ∈ f(A) ↔ ∃ x ∈ A, f x = y",
  "Set.mem_preimage": "x ∈ f⁻¹(B) ↔ f x ∈ B",
  "Set.ext_iff": "A = B ↔ ∀ x, x ∈ A ↔ x ∈ B",
  "Set.compl_union": "(A ∪ B)ᶜ = Aᶜ ∩ Bᶜ（ド・モルガン）",
  "Set.disjoint_left": "A, B が交わらない ↔ A の元は B に入らない",
  sum_range_succ: "0..n の和 ＝ 0..n-1 の和 ＋ 最後の項",
  mul_add: "a(b + c) = ab + ac（分配法則）",
  continuous_def: "f が連続 ↔ 開集合の逆像がいつも開集合",
  isOpen_compl_iff: "Aᶜ が開 ↔ A が閉",
  "IsOpen.inter": "開集合どうしの共通部分は開",
  isOpen_compl: "A が閉なら Aᶜ は開",
  "Function.Surjective": "どの値にも、それに写る元がある（全射）",
  "Function.Injective": "f a = f b なら a = b（単射）",
  "IsOpen.union": "開集合どうしの和は開",
  "Continuous.isOpen_preimage": "連続写像による開集合の逆像は開",
  isOpen_preimage: "連続写像による開集合の逆像は開",
  "Or.inl": "左側が成り立てば「または」が成り立つ",
  "Or.inr": "右側が成り立てば「または」が成り立つ",
  "Iff.rfl": "P ↔ P",
  lt_irrefl: "a < a ではない",
  le_refl: "a ≤ a",
  not_le: "¬(a ≤ b) ↔ b < a",
};

const KEYWORDS = new Set(["theorem", "lemma", "example", "def", "by", "fun", "at", "with", "from", "in", "open", "variable", "namespace", "end", "import", "have", "show", "calc", "then", "else", "if", "λ", "let"]);

export type TokenKind = "keyword" | "tactic" | "comment" | "symbol" | "name" | "lemma" | "space";

export interface Token {
  text: string;
  kind: TokenKind;
}

/** Lean の 1 行を色分け用のトークンに分ける（厳密な構文解析ではない。見やすさのための近似） */
export function tokenizeLean(line: string): Token[] {
  const out: Token[] = [];
  const ci = line.indexOf("--");
  const code = ci >= 0 ? line.slice(0, ci) : line;
  const comment = ci >= 0 ? line.slice(ci) : "";
  const re = /(\s+)|([A-Za-z_Ͱ-Ͽἀ-῿][A-Za-z0-9_'.Ͱ-Ͽ₀-ₜ]*)|(.)/gu;
  let firstWord = true;
  for (let m = re.exec(code); m; m = re.exec(code)) {
    if (m[1]) {
      out.push({ text: m[1], kind: "space" });
      continue;
    }
    if (m[2]) {
      const w = m[2];
      if (KEYWORDS.has(w)) out.push({ text: w, kind: "keyword" });
      else if (firstWord && TACTIC_GLOSS[w]) out.push({ text: w, kind: "tactic" });
      else if (LEMMA_GLOSS[w] || /[a-z]_[a-z]/.test(w) || /^[A-Z][A-Za-z]*\.[a-z]/.test(w)) out.push({ text: w, kind: "lemma" });
      else out.push({ text: w, kind: "name" });
      firstWord = false;
      continue;
    }
    const ch = m[3]!;
    if (ch === "·") {
      out.push({ text: ch, kind: "keyword" });
      continue; // 「·」の次の語はタクティク
    }
    out.push({ text: ch, kind: "symbol" });
    firstWord = false;
  }
  if (comment) out.push({ text: comment, kind: "comment" });
  return out;
}

/** 手の区切りの印・コメントだけの行か（表示では隠す） */
export function isMarkerOrCommentLine(line: string): boolean {
  return /^\s*(·\s*)?--/.test(line);
}

/** 一手のコードに出てくるタクティクと補題の意味（出てきた順、重複なし） */
export function glossForCode(code: string): { term: string; meaning: string; kind: "tactic" | "lemma" }[] {
  const out: { term: string; meaning: string; kind: "tactic" | "lemma" }[] = [];
  const seen = new Set<string>();
  for (const raw of code.split("\n")) {
    if (isMarkerOrCommentLine(raw) && !/^\s*·\s*--/.test(raw)) continue;
    const line = raw.replace(/--.*$/, "");
    const head = line.trim().replace(/^·\s*/, "");
    const two = /^simp only\b/.test(head) ? "simp only" : null;
    const first = two ?? /^([A-Za-z_']+)/.exec(head)?.[1];
    if (first && TACTIC_GLOSS[first] && !seen.has(first)) {
      seen.add(first);
      out.push({ term: first, meaning: TACTIC_GLOSS[first]!, kind: "tactic" });
    }
    for (const m of line.matchAll(/[A-Za-z_][A-Za-z0-9_'.]*/g)) {
      // 「Set.ext_iff.mp」「hg.isOpen_preimage」のような名前は、途中の部分でも辞書を引く
      const parts = m[0].split(".");
      let found: string | null = null;
      for (let len = parts.length; len >= 1 && !found; len--) {
        for (let i = 0; i + len <= parts.length && !found; i++) {
          const k = parts.slice(i, i + len).join(".");
          if (LEMMA_GLOSS[k]) found = k;
        }
      }
      if (found && !seen.has(found)) {
        seen.add(found);
        out.push({ term: found, meaning: LEMMA_GLOSS[found]!, kind: "lemma" });
      }
    }
  }
  return out;
}

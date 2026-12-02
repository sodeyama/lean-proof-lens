/**
 * 定義の辞書（紙の定義と Lean の名前）。深掘りで、いまの手に出てくる語の定義を出すのに使う。
 * 紙の定義は標準的な書き方で一から書いたもの（特定の本の文章ではない）。数式は $…$。
 */

import { MATH_TERMS } from "./mathTerms.ts";

export interface Definition {
  key: string;
  title: string;
  /** Lean での名前（この名前がコードやゴールに出てきたら、この定義を出す） */
  lean: string[];
  paper: string;
  /** 噛み砕いた説明（定義のページで出す） */
  explain?: string;
  /** 例（$…$ 可） */
  examples?: string[];
  /** 定義を満たさない例（反例） */
  nonExamples?: string[];
  /** 説明の文の中でこの語が出たら、レンズで開けるようにする（式のページの用語） */
  words?: string[];
}

/** 定義のページで出す説明・例・反例（標準的な数学として一から書いたもの） */
const EXTRA: Record<string, Pick<Definition, "explain" | "examples" | "nonExamples">> = {
  subset: { explain: "「A の元はどれも B に入っている」こと。A = B のときも A ⊆ B は成り立つ。示すときは、A の元を一つ任意に取って、それが B に入ることを言う。", examples: ["$\\{1, 2\\} \\subseteq \\{1, 2, 3\\}$", "どんな $A$ でも $\\emptyset \\subseteq A$、$A \\subseteq A$"], nonExamples: ["$\\{1, 4\\} \\not\\subseteq \\{1, 2, 3\\}$（4 が入っていない）"] },
  "set-eq": { explain: "集合は「何が入っているか」だけで決まる。並べ方や重複は関係ない。だから等しいことは、両方向の包含（⊆ と ⊇）で示す。", examples: ["$\\{1, 2\\} = \\{2, 1\\} = \\{1, 1, 2\\}$", "$\\{x \\in \\mathbb{R} \\mid x^2 = 1\\} = \\{-1, 1\\}$"], nonExamples: ["$\\{1\\} \\ne \\{\\{1\\}\\}$（元が 1 か、集合 {1} か）"] },
  compl: { explain: "全体集合 X の中で、A に入らないものを全部集めた集合。どの全体集合で考えているかで中身が変わる。", examples: ["$X = \\mathbb{Z}$, $A$ = 偶数全体なら $A^c$ = 奇数全体"], nonExamples: [] },
  image: { explain: "A の元を f で送った先を全部集めた集合。y が像に入るかは「y に送られてくる元が A の中にあるか」で決まる（∃ の形）。", examples: ["$f(x) = x^2$, $A = \\{-1, 1, 2\\}$ なら $f(A) = \\{1, 4\\}$"], nonExamples: [] },
  preimage: { explain: "f で送ると B に入るような元を全部集めた集合。f の逆写像が無くても定義できる。∩・∪・補集合ときれいに入れ替わる。", examples: ["$f(x) = x^2$ のとき $f^{-1}(\\{4\\}) = \\{-2, 2\\}$、$f^{-1}(\\{-1\\}) = \\emptyset$"], nonExamples: [] },
  injective: { explain: "違う元は違う元に送る写像（1 対 1）。示すときは「f(a) = f(b) と仮定して a = b を導く」。", examples: ["$f(x) = 2x + 1$（$\\mathbb{R} \\to \\mathbb{R}$）"], nonExamples: ["$f(x) = x^2$（$\\mathbb{R} \\to \\mathbb{R}$）：$f(-1) = f(1)$"] },
  surjective: { explain: "行き先の集合のどの元にも、そこへ送られてくる元がある写像（もれなく覆う）。示すときは y を任意に取り、f(x) = y となる x を作る。", examples: ["$f(x) = x^3$（$\\mathbb{R} \\to \\mathbb{R}$）"], nonExamples: ["$f(x) = x^2$（$\\mathbb{R} \\to \\mathbb{R}$）：$-1$ に送られる元が無い"] },
  bijective: { explain: "1 対 1 で、しかももれなく対応する写像。逆写像をもつことと同じ。集合の「大きさ（濃度）が等しい」ことを全単射で定義する。", examples: ["$\\mathbb{N} \\to$ 偶数全体, $n \\mapsto 2n$"], nonExamples: [] },
  equivalence: { explain: "「同じとみなす」関係の条件。同値関係があると、集合を互いに交わらない同値類に分けられる（類別）。", examples: ["整数の「n で割った余りが等しい」", "三角形の「相似」"], nonExamples: ["実数の $\\le$（対称律が成り立たない）"] },
  countable: { explain: "自然数で番号を付けて並べ尽くせる集合。有限集合、ℕ、ℤ、ℚ は可算。ℝ は可算でない（対角線論法）。", examples: ["$\\mathbb{Z}$, $\\mathbb{Q}$, $\\mathbb{N} \\times \\mathbb{N}$"], nonExamples: ["$\\mathbb{R}$", "$\\mathbb{N}$ の冪集合"] },
  "partial-order": { explain: "大小の比べ方の条件。どの二つも比べられる（全順序）とは限らない。", examples: ["集合の包含 $\\subseteq$", "自然数の割り切る関係"], nonExamples: ["整数の $<$（反射律 $a < a$ が成り立たない）"] },
  zorn: { explain: "無限のものの中から「これ以上大きくできないもの」を取り出す道具。基底の存在、極大イデアルの存在などで使う。", examples: ["ベクトル空間の一次独立な部分集合を包含で並べると、極大なもの（基底）がある"], nonExamples: [] },
  topology: { explain: "「どれが開集合か」を決めることで、近さ・連続・収束を距離なしで語れるようにしたもの。同じ集合に、いろいろな位相が入る。", examples: ["$\\mathbb{R}$ の通常の位相（開区間の和）", "離散位相（すべての部分集合が開）", "密着位相（$\\emptyset$ と全体だけが開）"], nonExamples: ["$\\{1,2,3\\}$ 上で $\\{\\emptyset, \\{1\\}, \\{2\\}, X\\}$（$\\{1\\} \\cup \\{2\\}$ が入っていない）"] },
  open: { explain: "位相を決めたときに「開集合」と指定された集合。直観的には「境界を含まない」「各点のまわりに少し余裕がある」集合。", examples: ["$\\mathbb{R}$ の開区間 $(0, 1)$"], nonExamples: ["$\\mathbb{R}$ の閉区間 $[0, 1]$（端点 0 のまわりに余裕が無い）"] },
  closed: { explain: "補集合が開集合であること。「開でない」ことではない。開でも閉でもある集合も、どちらでもない集合もある。", examples: ["$\\mathbb{R}$ の $[0, 1]$", "$\\mathbb{R}$ 自身（開でも閉でもある）"], nonExamples: ["$\\mathbb{R}$ の $[0, 1)$（開でも閉でもない）"] },
  continuous: { explain: "開集合を逆像で引き戻すと開集合になる写像。距離空間では、ε-δ の連続と同じことになる。", examples: ["多項式関数 $\\mathbb{R} \\to \\mathbb{R}$", "恒等写像"], nonExamples: ["符号関数（0 で跳ぶ）"] },
  metric: { explain: "二点の「距離」を決めた集合。距離から開球が決まり、開球で開集合（位相）が決まる。", examples: ["$\\mathbb{R}^n$ のユークリッド距離", "離散距離（違えば 1、同じなら 0）"], nonExamples: [] },
  ball: { explain: "中心からの距離が r 未満の点を全部集めた集合（境界の球面は含まない）。距離空間の開集合の基本の形。", examples: ["$\\mathbb{R}$ では $B(x, r) = (x - r, x + r)$"], nonExamples: [] },
  compact: { explain: "どんな開被覆も有限個で済ませられる集合。ℝⁿ では「有界な閉集合」と同じ（ハイネ・ボレル）。連続関数は最大値・最小値をとる。", examples: ["$[0, 1]$", "有限集合"], nonExamples: ["$(0, 1)$（$(1/n, 1)$ の被覆は有限個で済まない）", "$\\mathbb{R}$"] },
  connected: { explain: "二つの交わらない開集合に分けられない、ひとつながりの集合。ℝ の連結な部分集合は区間。中間値の定理の背景。", examples: ["$\\mathbb{R}$ の区間"], nonExamples: ["$(0, 1) \\cup (2, 3)$"] },
  hausdorff: { explain: "違う 2 点を、交わらない開集合で引き離せる空間。点列の極限が一つに決まる。", examples: ["距離空間（いつもハウスドルフ）"], nonExamples: ["2 点以上の集合の密着位相"] },
  cauchy: { explain: "先へ行くほど項どうしが互いにいくらでも近づく点列。極限の値を知らなくても判定できる。どのコーシー列も収束する空間を完備という。", examples: ["$\\mathbb{R}$ の収束する数列"], nonExamples: ["$\\mathbb{Q}$ で $\\sqrt{2}$ に近づく小数の列（コーシー列だが $\\mathbb{Q}$ では収束しない）"] },
  norm: { explain: "ベクトルの「長さ」。ノルムから距離 $d(x, y) = \\|x - y\\|$ が決まる。完備なノルム空間がバナッハ空間。", examples: ["$\\mathbb{R}^n$ のユークリッドノルム", "最大値ノルム $\\max_i |x_i|$"], nonExamples: [] },
};


export const DEFINITIONS: Definition[] = [
  { key: "subset", title: "包含 ⊆", lean: ["⊆", "HasSubset"], paper: "$A \\subseteq B$ とは、任意の $x$ について $x \\in A$ ならば $x \\in B$ が成り立つこと。" },
  { key: "set-eq", title: "集合の相等（外延性）", lean: ["ext", "Set.ext"], paper: "集合 $A, B$ が等しいとは、同じ元をもつこと：任意の $x$ について $x \\in A \\iff x \\in B$。" },
  { key: "compl", title: "補集合", lean: ["ᶜ", "compl"], paper: "全体集合 $X$ の部分集合 $A$ の補集合 $A^c = \\{x \\in X \\mid x \\notin A\\}$。" },
  { key: "image", title: "像", lean: ["''", "Set.image"], paper: "写像 $f : X \\to Y$ と $A \\subseteq X$ について、$f(A) = \\{\\, f(x) \\mid x \\in A \\,\\}$。$y \\in f(A) \\iff$ ある $x \\in A$ で $f(x) = y$。" },
  { key: "preimage", title: "逆像", lean: ["⁻¹'", "Set.preimage"], paper: "写像 $f : X \\to Y$ と $B \\subseteq Y$ について、$f^{-1}(B) = \\{\\, x \\in X \\mid f(x) \\in B \\,\\}$。" },
  { key: "injective", title: "単射", lean: ["Function.Injective", "Injective"], paper: "$f$ が単射とは、任意の $a, b$ について $f(a) = f(b)$ ならば $a = b$ であること。" },
  { key: "surjective", title: "全射", lean: ["Function.Surjective", "Surjective"], paper: "$f : X \\to Y$ が全射とは、任意の $y \\in Y$ について $f(x) = y$ となる $x \\in X$ があること。" },
  { key: "bijective", title: "全単射", lean: ["Function.Bijective", "Bijective"], paper: "単射かつ全射であること。集合 $X, Y$ の間に全単射があるとき、$X$ と $Y$ は対等（濃度が等しい）という。" },
  { key: "equivalence", title: "同値関係", lean: ["Equivalence", "Setoid"], paper: "集合 $X$ 上の関係 $\\sim$ が同値関係とは、反射律 $x \\sim x$、対称律 $x \\sim y \\Rightarrow y \\sim x$、推移律 $x \\sim y,\\ y \\sim z \\Rightarrow x \\sim z$ を満たすこと。" },
  { key: "countable", title: "可算", lean: ["Set.Countable", "Countable"], paper: "集合が可算とは、有限であるか、自然数全体 $\\mathbb{N}$ と対等であること（$\\mathbb{N}$ への単射があること、と同値）。" },
  { key: "partial-order", title: "半順序", lean: ["PartialOrder", "≤"], paper: "関係 $\\le$ が半順序とは、反射律 $a \\le a$、反対称律 $a \\le b,\\ b \\le a \\Rightarrow a = b$、推移律 $a \\le b,\\ b \\le c \\Rightarrow a \\le c$ を満たすこと。" },
  { key: "zorn", title: "Zorn の補題", lean: ["zorn_le", "zorn_subset", "zorn_le_nonempty"], paper: "半順序集合 $P$ のどの鎖（全順序部分集合）も $P$ に上界をもつなら、$P$ には極大元がある。選択公理と同値。" },
  { key: "topology", title: "位相空間", lean: ["TopologicalSpace"], paper: "集合 $X$ とその部分集合の族 $\\mathcal{O}$（開集合系）の組で、(1) $\\emptyset, X \\in \\mathcal{O}$、(2) $\\mathcal{O}$ の元の任意個の和集合は $\\mathcal{O}$ に属する、(3) $\\mathcal{O}$ の元の有限個の共通部分は $\\mathcal{O}$ に属する、を満たすもの。" },
  { key: "open", title: "開集合", lean: ["IsOpen"], paper: "位相空間 $(X, \\mathcal{O})$ で、$U \\in \\mathcal{O}$ であるとき $U$ を開集合という。距離空間では「任意の $y \\in U$ に対して $B(y, \\varepsilon) \\subseteq U$ となる $\\varepsilon > 0$ がある」ことと同じ。" },
  { key: "closed", title: "閉集合", lean: ["IsClosed"], paper: "補集合 $F^c$ が開集合であるとき、$F$ を閉集合という。" },
  { key: "continuous", title: "連続写像", lean: ["Continuous"], paper: "位相空間の間の写像 $f : X \\to Y$ が連続とは、$Y$ の任意の開集合 $U$ について $f^{-1}(U)$ が $X$ の開集合であること。" },
  { key: "metric", title: "距離空間", lean: ["MetricSpace", "dist", "PseudoMetricSpace"], paper: "集合 $X$ と関数 $d : X \\times X \\to \\mathbb{R}$ の組で、$d(x,y) \\ge 0$ かつ $d(x,y) = 0 \\iff x = y$、$d(x,y) = d(y,x)$、三角不等式 $d(x,z) \\le d(x,y) + d(y,z)$ を満たすもの。" },
  { key: "ball", title: "開球", lean: ["Metric.ball", "ball"], paper: "距離空間で、中心 $x$・半径 $r$ の開球 $B(x, r) = \\{\\, y \\mid d(y, x) < r \\,\\}$。" },
  { key: "compact", title: "コンパクト", lean: ["IsCompact", "CompactSpace"], paper: "集合 $K$ がコンパクトとは、$K$ を覆う任意の開集合の族（開被覆）から、有限個を選んで $K$ を覆えること。" },
  { key: "connected", title: "連結", lean: ["IsConnected", "IsPreconnected", "ConnectedSpace"], paper: "空でない集合が連結とは、互いに交わらない二つの開集合で、両方と交わるように分けることができないこと。" },
  { key: "hausdorff", title: "ハウスドルフ空間（T₂）", lean: ["T2Space"], paper: "異なる任意の 2 点 $x \\ne y$ に対して、$x \\in U$, $y \\in V$, $U \\cap V = \\emptyset$ となる開集合 $U, V$ があること。" },
  { key: "cauchy", title: "コーシー列", lean: ["CauchySeq"], paper: "点列 $(x_n)$ がコーシー列とは、任意の $\\varepsilon > 0$ に対して、ある $N$ があって $m, n \\ge N$ なら $d(x_m, x_n) < \\varepsilon$ となること。" },
  { key: "norm", title: "ノルム", lean: ["‖", "norm", "NormedAddCommGroup"], paper: "ベクトル空間上の関数 $\\|\\cdot\\|$ で、$\\|x\\| = 0 \\iff x = 0$、$\\|cx\\| = |c|\\,\\|x\\|$、三角不等式 $\\|x+y\\| \\le \\|x\\| + \\|y\\|$ を満たすもの。" },
].map((d): Definition => ({ ...d, ...(EXTRA[d.key] ?? {}) })).concat(MATH_TERMS);

/**
 * 説明の文に出てくる用語（words が文中にあるもの。出てきた順、重複なし）。
 * 短い語が長い語の中にあるとき（分散 ⊂ 共分散、尤度 ⊂ 対数尤度）は、長い語の一致だけを数える
 */
export function termsIn(text: string): Definition[] {
  const low = text.toLowerCase();
  const spans: { d: Definition; at: number; end: number }[] = [];
  for (const d of DEFINITIONS) {
    for (const w of d.words ?? []) {
      const ww = w.toLowerCase();
      for (let i = low.indexOf(ww); i >= 0; i = low.indexOf(ww, i + 1)) spans.push({ d, at: i, end: i + ww.length });
    }
  }
  const kept = spans.filter((a) => !spans.some((b) => b !== a && b.end - b.at > a.end - a.at && b.at <= a.at && a.end <= b.end));
  const first = new Map<string, number>();
  for (const k of kept) first.set(k.d.key, Math.min(first.get(k.d.key) ?? Infinity, k.at));
  return [...first.entries()].sort((a, b) => a[1] - b[1]).map(([key]) => DEFINITIONS.find((d) => d.key === key)!);
}

/** コードやゴールの文字列に出てくる定義（出てきた順、重複なし） */
export function definitionsIn(text: string): Definition[] {
  const hits: { d: Definition; at: number }[] = [];
  for (const d of DEFINITIONS) {
    let at = -1;
    for (const name of d.lean) {
      const re = /^[A-Za-z]/.test(name) ? new RegExp(`(^|[^A-Za-z0-9_.])${name.replace(/\./g, "\\.")}(?![A-Za-z0-9_])`) : null;
      const i = re ? (re.exec(text)?.index ?? -1) : text.indexOf(name);
      if (i >= 0 && (at < 0 || i < at)) at = i;
    }
    if (at >= 0) hits.push({ d, at });
  }
  return hits.sort((a, b) => a.at - b.at).map((h) => h.d);
}

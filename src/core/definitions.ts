/**
 * 定義の辞書（紙の定義と Lean の名前）。深掘りで、いまの手に出てくる語の定義を出すのに使う。
 * 紙の定義は標準的な書き方で一から書いたもの（特定の本の文章ではない）。数式は $…$。
 */

export interface Definition {
  key: string;
  title: string;
  /** Lean での名前（この名前がコードやゴールに出てきたら、この定義を出す） */
  lean: string[];
  paper: string;
}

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
];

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

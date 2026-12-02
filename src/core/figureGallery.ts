/**
 * 図の部品の見本（種類ごとに 1 つ以上）。教材を作るときの書き方の手本で、テストでも全種類を描いて確かめる。
 */
import type { FigureContent } from "./types.ts";

export const FIGURE_GALLERY: FigureContent[] = [
  { id: "g.venn3", caption: "A ∩ (B ∪ C)", kind: "venn3", sets: ["A", "B", "C"], universe: "U", regions: ["ab", "ac", "abc"] },
  { id: "g.numberline", caption: "[a, b) と [b, c)", kind: "numberline", range: [0, 10], segments: [{ from: 1, to: 5, closed: [true, false], label: "[a, b)" }, { from: 5, to: 9, closed: [true, false], label: "[b, c)", color: "green" }], points: [{ x: 5, label: "b" }] },
  { id: "g.map", caption: "単射でない写像", kind: "map", name: "f", from: { label: "X", items: ["1", "2", "3"] }, to: { label: "Y", items: ["a", "b", "c"] }, arrows: [[0, 0], [1, 0], [2, 2]], highlightTo: [0] },
  { id: "g.hasse", caption: "{1,2,3} の部分集合と ⊆", kind: "hasse", levels: [["∅"], ["{1}", "{2}", "{3}"], ["{1,2}", "{1,3}", "{2,3}"], ["{1,2,3}"]], edges: [["∅", "{1}"], ["∅", "{2}"], ["∅", "{3}"], ["{1}", "{1,2}"], ["{1}", "{1,3}"], ["{2}", "{1,2}"], ["{2}", "{2,3}"], ["{3}", "{1,3}"], ["{3}", "{2,3}"], ["{1,2}", "{1,2,3}"], ["{1,3}", "{1,2,3}"], ["{2,3}", "{1,2,3}"]], highlight: ["{1}", "{2}"] },
  { id: "g.balls", caption: "開球の中の点のまわりに小さい球", kind: "balls", balls: [{ center: [80, 50], r: 42, label: "B(x, r)" }, { center: [100, 38], r: 14, color: "yellow" }], points: [{ at: [80, 50], label: "x" }, { at: [100, 38], label: "y", color: "yellow" }], segments: [{ from: [80, 50], to: [100, 38] }] },
  { id: "g.graph", caption: "2 状態のマルコフ連鎖", kind: "graph", nodes: [{ id: "x", at: [15, 50] }, { id: "y", at: [85, 50] }], edges: [{ from: "x", to: "y", label: "0.3", bend: 0.5, color: "green" }, { from: "y", to: "x", label: "0.6", bend: 0.5, color: "pink" }] },
  { id: "g.function", caption: "x² と、0 から 1 の下の面積", kind: "function", x: [-1.5, 1.5], curves: [{ expr: "x^2", label: "x²" }, { expr: "sin(2*x)", label: "sin 2x", color: "green" }], shade: { expr: "x^2", from: 0, to: 1 }, points: [{ x: 1, y: 1, label: "(1, 1)" }] },
  { id: "g.sequence", caption: "1/n は 0 に近づく", kind: "sequence", expr: "1/n", n: 20, limit: 0, eps: 0.1, label: "0" },
  { id: "g.density", caption: "標準正規分布と、−1 から 1 の確率", kind: "density", x: [-4, 4], dists: [{ family: "normal", params: [0, 1], label: "N(0, 1)" }, { family: "normal", params: [1, 1.5], label: "N(1, 1.5²)", color: "pink" }], shade: { dist: 0, from: -1, to: 1 } },
  { id: "g.histogram", caption: "度数分布", kind: "histogram", edges: [0, 5, 10, 15, 20, 25], samples: [3, 4.9, 5, 6, 7, 8.8, 9.9, 10, 10.4, 11, 12.5, 13, 14.8, 15, 16, 18, 21], highlight: [1], xlabel: "km/h" },
  { id: "g.scatter", caption: "二つのクラスと射影の向き", kind: "scatter", points: [{ x: 1, y: 3 }, { x: 1.5, y: 3.6 }, { x: 2, y: 2.8 }, { x: 0.8, y: 2.5 }, { x: 4, y: 1, group: 1 }, { x: 4.6, y: 1.6, group: 1 }, { x: 5, y: 0.8, group: 1 }, { x: 4.2, y: 0.3, group: 1 }], means: true, labels: ["μ₀", "μ₁"], arrow: { from: [0.5, 4], to: [5.5, 0], label: "w" } },
  { id: "g.values", caption: "数表：x = 1 での差分商 ((1+h)² − 1)/h が 2 に近づく", kind: "values", var: "h", at: [1, 0.5, 0.1, 0.01, 0.001], rows: [{ label: "((1+h)^2 - 1)/h", expr: "((1+h)^2 - 1)/h" }] },
  { id: "g.linmap", caption: "線形写像：格子は格子に、平行四辺形は平行四辺形に写る", kind: "linmap", matrix: [[1.4, 0.5], [0.25, 1]], vectors: [{ v: [1.5, 0], label: "au" }, { v: [0, 1], label: "bv" }] },
  { id: "g.mcmc", caption: "メトロポリス法：連鎖のヒストグラムが目標の密度に重なる", kind: "mcmc", target: "0.6*exp(-(x+1.2)^2/0.5) + 0.4*exp(-(x-1.5)^2/0.98)", step: 1, steps: 20000, seed: 7, range: [-3.5, 4] },
  { id: "g.bartlett", caption: "Bartlett 分解：5×3 の標準正規行列の QR 分解で、r₂₂² は自由度 4 のカイ二乗に従う", kind: "bartlett", n: 5, p: 3, j: 2, draws: 3000, seed: 5 },
  { id: "g.jacobian", caption: "変数変換 R → RᵀR のヤコビアン：数値微分と公式が一致する", kind: "jacobian", samples: [[1.3, 0.4, 0.8], [0.7, -1.1, 2.0], [1.2, 0.3, -0.5, 0.9, 0.2, 1.4]] },
  { id: "g.simulation", caption: "乱数：標準正規 5 個の二乗和と、自由度 5 のカイ二乗", kind: "simulation", sample: { family: "normal", params: [0, 1] }, size: 5, stat: "sumsq", draws: 3000, seed: 3, range: [0, 20], bins: 30, overlay: { family: "chisq", params: [5], label: "χ²₅" } },
  { id: "g.ellipse", caption: "共分散行列の楕円", kind: "scatter", points: [{ x: -1, y: -0.8 }, { x: 0.5, y: 0.2 }, { x: 1.2, y: 1.1 }, { x: -0.3, y: 0.4 }, { x: 0.8, y: 0.3 }], ellipses: [{ center: [0, 0], cov: [[1, 0.6], [0.6, 0.8]], label: "Σ" }] },
  { id: "g.gamma", caption: "ガンマ分布の密度（形 2・率 1、形 5・率 1）", kind: "density", x: [0, 12], dists: [{ family: "gamma", params: [2, 1], label: "Gamma(2, 1)" }, { family: "gamma", params: [5, 1], label: "Gamma(5, 1)", color: "green" }] },
  { id: "g.boxplot", caption: "二つの群の箱ひげ図", kind: "boxplot", groups: [{ label: "A", values: [3, 4, 4.5, 5, 5.5, 6, 7, 9] }, { label: "B", values: [5, 6, 6.5, 7, 7.2, 8, 8.5, 10] }] },
];

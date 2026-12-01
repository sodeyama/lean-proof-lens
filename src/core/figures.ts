/**
 * 図（SVG）を作る。紙の証明を補う直観の図で、証明ではない。
 * 端末では PNG にして Kitty の画像で出す（src/node/figureImages.ts）。Web では SVG をそのまま使える。
 * ここは表示にも実行環境にも依存しない（文字列の SVG を返すだけ）。
 */
import type { Lesson } from "./types.ts";

export interface Figure {
  /** 同じ図を二度描かないための鍵 */
  key: string;
  svg: string;
  /** SVG の幅と高さ（px） */
  w: number;
  h: number;
  caption: string;
}

const P = {
  bg: "#1d1b17",
  fg: "#f1e7d0",
  dim: "#8a8f99",
  line: "#59606d",
  blue: "#8fc1ff",
  yellow: "#f5c451",
  green: "#82d99a",
  pink: "#f0a6dd",
  red: "#ff8a80",
};
const FONT = `font-family="Hiragino Sans, STIX Two Math, Apple Symbols, sans-serif"`;

function svg(w: number, h: number, body: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" ${FONT} font-size="13"><rect width="${w}" height="${h}" rx="8" fill="${P.bg}"/>${body}</svg>`;
}
const text = (x: number, y: number, s: string, color = P.fg, extra = "") => `<text x="${x}" y="${y}" fill="${color}" ${extra}>${esc(s)}</text>`;
const esc = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    // ᶜ（上付きの c）はフォントに無いことがあるので、小さい c を上にずらして描く
    .replace(/ᶜ/g, '<tspan dy="-6" font-size="70%">c</tspan><tspan dy="6"></tspan>');
/** 図の中の ID（マスク・切り抜き・矢印）を、図ごとに別にする（同じ画面に複数の図があっても混ざらない） */
const uid = (key: string) => key.replace(/[^A-Za-z0-9]/g, (c) => `_${c.codePointAt(0)!.toString(16)}_`);
const dot = (x: number, y: number, color = P.fg, r = 3.5) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${color}"/>`;
const arrow = (x1: number, y1: number, x2: number, y2: number, color: string, id: string) =>
  `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="1.4" marker-end="url(#${id})"/>`;
const arrowDef = (id: string, color = P.dim) =>
  `<defs><marker id="${id}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="${color}"/></marker></defs>`;
const fig = (key: string, w: number, h: number, body: string, caption = "図は直観の例（証明ではない）"): Figure => ({ key, svg: svg(w, h, body), w, h, caption });

// ---------------------------------------------------------------------------
// ベン図（2 つの集合）。regions のうち outside・a・b・ab を色付けし、point の領域に点を置く

export function vennFigure(sets: [string, string], universe: string, regions: string[], point?: string): Figure {
  const W = 320;
  const H = 170;
  const A = { x: 125, y: 88, r: 58 };
  const B = { x: 195, y: 88, r: 58 };
  const on = (r: string) => regions.includes(r);
  const fillA = `<circle cx="${A.x}" cy="${A.y}" r="${A.r}"/>`;
  const fillB = `<circle cx="${B.x}" cy="${B.y}" r="${B.r}"/>`;
  const key = `venn:${sets.join(",")}:${universe}:${[...regions].sort().join(",")}:${point ?? ""}`;
  const u = uid(key);
  const defs = `<defs>
    <clipPath id="${u}cA">${fillA}</clipPath>
    <mask id="${u}notB"><rect width="${W}" height="${H}" fill="white"/><circle cx="${B.x}" cy="${B.y}" r="${B.r}" fill="black"/></mask>
    <mask id="${u}notA"><rect width="${W}" height="${H}" fill="white"/><circle cx="${A.x}" cy="${A.y}" r="${A.r}" fill="black"/></mask>
    <mask id="${u}out"><rect width="${W}" height="${H}" fill="white"/><circle cx="${A.x}" cy="${A.y}" r="${A.r}" fill="black"/><circle cx="${B.x}" cy="${B.y}" r="${B.r}" fill="black"/></mask>
  </defs>`;
  const hl = P.yellow;
  const parts = [
    on("outside") ? `<rect x="12" y="12" width="${W - 24}" height="${H - 24}" rx="6" fill="${hl}" fill-opacity="0.28" mask="url(#${u}out)"/>` : "",
    on("a") ? `<circle cx="${A.x}" cy="${A.y}" r="${A.r}" fill="${hl}" fill-opacity="0.35" mask="url(#${u}notB)"/>` : "",
    on("b") ? `<circle cx="${B.x}" cy="${B.y}" r="${B.r}" fill="${hl}" fill-opacity="0.35" mask="url(#${u}notA)"/>` : "",
    on("ab") ? `<circle cx="${B.x}" cy="${B.y}" r="${B.r}" fill="${hl}" fill-opacity="0.45" clip-path="url(#${u}cA)"/>` : "",
  ].join("");
  const pt: Record<string, [number, number]> = { outside: [40, 40], a: [100, 88], b: [220, 88], ab: [160, 88] };
  const p = point && pt[point] ? dot(pt[point]![0], pt[point]![1], P.pink, 4.5) + text(pt[point]![0] + 7, pt[point]![1] - 6, "x", P.pink) : "";
  const body = `${defs}<rect x="12" y="12" width="${W - 24}" height="${H - 24}" rx="6" fill="none" stroke="${P.line}"/>${parts}
    <circle cx="${A.x}" cy="${A.y}" r="${A.r}" fill="none" stroke="${P.blue}" stroke-width="1.6"/>
    <circle cx="${B.x}" cy="${B.y}" r="${B.r}" fill="none" stroke="${P.green}" stroke-width="1.6"/>
    ${text(A.x - 48, A.y - 42, sets[0], P.blue, 'font-weight="bold"')}${text(B.x + 38, B.y - 42, sets[1], P.green, 'font-weight="bold"')}
    ${text(22, H - 20, universe, P.dim)}${p}`;
  return fig(key, W, H, body);
}

// ---------------------------------------------------------------------------
// 棒グラフ（半開区間のゾーンごとの度数）。zone<i> と edge:<値> を色付け

export function barsFigure(edges: number[], samples: number[], unit: string, regions: string[]): Figure {
  const W = 340;
  const H = 170;
  const n = edges.length - 1;
  const counts = Array.from({ length: n }, (_, i) => samples.filter((v) => v >= edges[i]! && v < edges[i + 1]!).length);
  const max = Math.max(1, ...counts);
  const x0 = 30;
  const bw = (W - 50) / n;
  const y0 = H - 34;
  let body = `<line x1="${x0}" y1="${y0}" x2="${W - 16}" y2="${y0}" stroke="${P.line}"/>`;
  counts.forEach((c, i) => {
    const h = (c / max) * (H - 70);
    const on = regions.includes(`zone${i}`);
    body += `<rect x="${x0 + i * bw + 3}" y="${y0 - h}" width="${bw - 6}" height="${h}" rx="2" fill="${on ? P.yellow : P.blue}" fill-opacity="${on ? 0.85 : 0.45}"/>`;
    body += text(x0 + i * bw + bw / 2 - 4, y0 - h - 5, String(c), on ? P.yellow : P.dim, 'font-size="11"');
  });
  edges.forEach((e, i) => {
    const x = x0 + i * bw;
    const on = regions.includes(`edge:${e}`);
    if (on) body += `<line x1="${x}" y1="22" x2="${x}" y2="${y0 + 4}" stroke="${P.pink}" stroke-width="2" stroke-dasharray="4 3"/>`;
    body += text(x - 6, y0 + 16, String(e), on ? P.pink : P.dim, 'font-size="11"');
  });
  body += text(W - 60, H - 6, unit, P.dim, 'font-size="11"');
  return fig(`bars:${edges.join(",")}:${regions.sort().join(",")}`, W, H, body, "人工データの例（証明ではない）");
}

// ---------------------------------------------------------------------------
// 定義ごとの図

function blob(cx: number, cy: number, rx: number, ry: number, color: string, opts = "") {
  return `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${color}" fill-opacity="0.18" stroke="${color}" stroke-width="1.5" ${opts}/>`;
}

function mapFigure(key: string, pairs: [number, number][], xs: number, ys: number, opts: { highlightX?: number[]; highlightY?: number[]; labels?: [string, string]; title?: string }): Figure {
  const W = 320;
  const H = 186;
  const xy = (i: number, n: number, cx: number) => [cx, 40 + (i * 100) / Math.max(1, n - 1)] as const;
  const u = uid(key);
  let body = arrowDef(`${u}ar`, P.dim) + blob(80, 88, 48, 70, P.blue) + blob(240, 88, 48, 70, P.green);
  body += text(70, 16, opts.labels?.[0] ?? "X", P.blue, 'font-weight="bold"') + text(230, 16, opts.labels?.[1] ?? "Y", P.green, 'font-weight="bold"');
  for (let i = 0; i < xs; i++) {
    const [x, y] = xy(i, xs, 80);
    body += dot(x, y, opts.highlightX?.includes(i) ? P.yellow : P.fg, opts.highlightX?.includes(i) ? 5 : 3.5);
  }
  for (let j = 0; j < ys; j++) {
    const [x, y] = xy(j, ys, 240);
    body += dot(x, y, opts.highlightY?.includes(j) ? P.yellow : P.fg, opts.highlightY?.includes(j) ? 5 : 3.5);
  }
  for (const [i, j] of pairs) {
    const [x1, y1] = xy(i, xs, 80);
    const [x2, y2] = xy(j, ys, 240);
    body += arrow(x1 + 6, y1, x2 - 8, y2, P.dim, `${u}ar`);
  }
  if (opts.title) body += text(14, H - 8, opts.title, P.dim, 'font-size="11"');
  return fig(key, W, H, body);
}

export function definitionFigure(key: string): Figure | null {
  switch (key) {
    case "subset":
      return fig("def:subset", 300, 160, `<rect x="12" y="12" width="276" height="136" rx="6" fill="none" stroke="${P.line}"/>${blob(150, 80, 110, 58, P.green)}${blob(125, 82, 52, 34, P.blue)}${text(255, 40, "B", P.green, 'font-weight="bold"')}${text(118, 60, "A", P.blue, 'font-weight="bold"')}${dot(130, 92, P.pink, 4.5)}${text(138, 98, "x", P.pink)}${text(20, 152, "A のどの x も B に入る", P.dim, 'font-size="11"')}`);
    case "compl":
      return fig("def:compl", 300, 160, `<defs><mask id="complm"><rect width="300" height="160" fill="white"/><circle cx="140" cy="80" r="50" fill="black"/></mask></defs><rect x="12" y="12" width="276" height="136" rx="6" fill="${P.pink}" fill-opacity="0.25" mask="url(#complm)" stroke="${P.line}"/><circle cx="140" cy="80" r="50" fill="none" stroke="${P.blue}" stroke-width="1.6"/>${text(132, 84, "A", P.blue, 'font-weight="bold"')}${text(220, 40, "Aᶜ", P.pink, 'font-weight="bold"')}${text(20, 140, "X", P.dim)}`);
    case "set-eq":
      return fig("def:set-eq", 300, 150, `${blob(110, 75, 60, 50, P.blue)}${blob(190, 75, 60, 50, P.green)}${text(60, 30, "A ⊆ B", P.blue)}${text(190, 30, "B ⊆ A", P.green)}${text(80, 140, "両方向の包含 ⟺ A = B", P.dim, 'font-size="12"')}`);
    case "image":
      return mapFigure("def:image", [[0, 0], [1, 1], [2, 1], [3, 2], [4, 4]], 5, 5, { highlightX: [1, 2, 3], highlightY: [1, 2], title: "f(A)：A（黄）の元の行き先を集めたもの" });
    case "preimage":
      return mapFigure("def:preimage", [[0, 0], [1, 1], [2, 1], [3, 3], [4, 4]], 5, 5, { highlightX: [1, 2], highlightY: [1, 2], title: "f⁻¹(B)：B に送られてくる元" });
    case "injective":
      return mapFigure("def:injective", [[0, 0], [1, 2], [2, 3]], 3, 4, { title: "違う元は違う元へ（行き先が重ならない）" });
    case "surjective":
      return mapFigure("def:surjective", [[0, 0], [1, 1], [2, 1], [3, 2]], 4, 3, { title: "Y のどの元にも、矢印が届く" });
    case "bijective":
      return mapFigure("def:bijective", [[0, 1], [1, 0], [2, 2]], 3, 3, { title: "1 対 1 で、もれなく対応する" });
    case "partial-order": {
      const nodes: Record<string, [number, number]> = { "∅": [150, 140], "{1}": [80, 100], "{2}": [150, 100], "{3}": [220, 100], "{1,2}": [80, 55], "{1,3}": [150, 55], "{2,3}": [220, 55], "{1,2,3}": [150, 16] };
      const edges = [["∅", "{1}"], ["∅", "{2}"], ["∅", "{3}"], ["{1}", "{1,2}"], ["{1}", "{1,3}"], ["{2}", "{1,2}"], ["{2}", "{2,3}"], ["{3}", "{1,3}"], ["{3}", "{2,3}"], ["{1,2}", "{1,2,3}"], ["{1,3}", "{1,2,3}"], ["{2,3}", "{1,2,3}"]];
      let body = edges.map(([a, b]) => `<line x1="${nodes[a!]![0]}" y1="${nodes[a!]![1]}" x2="${nodes[b!]![0]}" y2="${nodes[b!]![1]}" stroke="${P.line}" stroke-width="1.3"/>`).join("");
      for (const [k, [x, y]] of Object.entries(nodes)) {
        const hot = k === "{1}" || k === "{2}";
        body += `<rect x="${x - 26}" y="${y - 10}" width="52" height="20" rx="4" fill="${P.bg}" stroke="${hot ? P.yellow : P.blue}"/>` + text(x - 3.5 * k.length, y + 4, k, hot ? P.yellow : P.fg, 'font-size="11"');
      }
      return fig("def:partial-order", 300, 160, body + text(232, 150, "⊆ の例", P.dim, 'font-size="11"'), "{1} と {2} は比べられない（全順序とは限らない）");
    }
    case "open":
      return fig("def:open", 300, 160, `<path d="M60,80 C60,30 140,20 190,35 C250,52 260,110 210,130 C160,150 70,135 60,80 Z" fill="${P.blue}" fill-opacity="0.18" stroke="${P.blue}" stroke-width="1.6" stroke-dasharray="6 4"/>${dot(185, 95, P.pink, 4)}${text(192, 92, "y", P.pink)}<circle cx="185" cy="95" r="24" fill="none" stroke="${P.yellow}" stroke-width="1.5" stroke-dasharray="4 3"/>${text(200, 128, "B(y, ε) ⊆ U", P.yellow, 'font-size="11"')}${text(80, 60, "U", P.blue, 'font-weight="bold"')}${text(20, 152, "境界（点線）は含まない。どの点にも余裕がある", P.dim, 'font-size="11"')}`);
    case "closed":
      return fig("def:closed", 300, 160, `<defs><mask id="closedm"><rect width="300" height="160" fill="white"/><circle cx="150" cy="78" r="50" fill="black"/></mask></defs><rect x="12" y="12" width="276" height="136" rx="6" fill="${P.pink}" fill-opacity="0.18" mask="url(#closedm)"/><circle cx="150" cy="78" r="50" fill="${P.blue}" fill-opacity="0.18" stroke="${P.blue}" stroke-width="2.4"/>${text(143, 82, "F", P.blue, 'font-weight="bold"')}${text(225, 36, "Fᶜ は開", P.pink)}${text(20, 152, "境界（実線）も含む。補集合が開集合", P.dim, 'font-size="11"')}`);
    case "ball":
      return fig("def:ball", 300, 160, `<circle cx="150" cy="80" r="56" fill="${P.blue}" fill-opacity="0.18" stroke="${P.blue}" stroke-width="1.6" stroke-dasharray="6 4"/>${dot(150, 80)}${text(140, 98, "x", P.fg)}<line x1="150" y1="80" x2="206" y2="80" stroke="${P.yellow}" stroke-width="1.5"/>${text(172, 74, "r", P.yellow)}${dot(130, 60, P.green)}${text(112, 56, "y", P.green)}${text(20, 152, "B(x, r) = { y | d(y, x) < r }（境界は含まない）", P.dim, 'font-size="11"')}`);
    case "metric":
      return fig("def:metric", 300, 160, `${dot(60, 120)}${dot(240, 120)}${dot(150, 30)}<line x1="60" y1="120" x2="240" y2="120" stroke="${P.yellow}" stroke-width="1.6"/><line x1="60" y1="120" x2="150" y2="30" stroke="${P.blue}" stroke-width="1.4"/><line x1="150" y1="30" x2="240" y2="120" stroke="${P.blue}" stroke-width="1.4"/>${text(44, 138, "x", P.fg)}${text(246, 138, "z", P.fg)}${text(146, 20, "y", P.fg)}${text(126, 138, "d(x, z)", P.yellow, 'font-size="12"')}${text(70, 70, "d(x, y)", P.blue, 'font-size="12"')}${text(196, 70, "d(y, z)", P.blue, 'font-size="12"')}${text(20, 154, "三角不等式 d(x, z) ≤ d(x, y) + d(y, z)", P.dim, 'font-size="11"')}`);
    case "continuous":
      return fig("def:continuous", 320, 160, `${arrowDef("contar", P.dim)}${blob(80, 80, 55, 60, P.blue)}${blob(240, 80, 55, 60, P.green)}<ellipse cx="240" cy="70" rx="26" ry="22" fill="${P.yellow}" fill-opacity="0.3" stroke="${P.yellow}" stroke-dasharray="4 3"/><ellipse cx="80" cy="85" rx="30" ry="26" fill="${P.yellow}" fill-opacity="0.3" stroke="${P.yellow}" stroke-dasharray="4 3"/>${arrow(140, 40, 190, 40, P.dim, "contar")}${text(160, 34, "f", P.dim)}${text(232, 74, "U", P.yellow, 'font-weight="bold"')}${text(62, 90, "f⁻¹(U)", P.yellow, 'font-size="12"')}${text(70, 16, "X", P.blue)}${text(232, 16, "Y", P.green)}${text(40, 154, "開集合 U の逆像も開集合", P.dim, 'font-size="11"')}`);
    case "hausdorff":
      return fig("def:hausdorff", 300, 150, `<circle cx="100" cy="72" r="45" fill="${P.blue}" fill-opacity="0.18" stroke="${P.blue}" stroke-dasharray="5 4"/><circle cx="205" cy="72" r="45" fill="${P.green}" fill-opacity="0.18" stroke="${P.green}" stroke-dasharray="5 4"/>${dot(100, 72)}${dot(205, 72)}${text(92, 92, "x", P.fg)}${text(197, 92, "y", P.fg)}${text(70, 30, "U", P.blue)}${text(225, 30, "V", P.green)}${text(40, 140, "違う 2 点を、交わらない開集合で引き離せる", P.dim, 'font-size="11"')}`);
    case "connected":
      return fig("def:connected", 320, 150, `<path d="M30,75 C30,30 110,25 140,60 C160,90 120,125 70,120 C40,116 30,100 30,75 Z" fill="${P.blue}" fill-opacity="0.2" stroke="${P.blue}"/>${text(70, 80, "連結", P.blue)}<ellipse cx="205" cy="70" rx="30" ry="26" fill="${P.pink}" fill-opacity="0.2" stroke="${P.pink}"/><ellipse cx="270" cy="85" rx="26" ry="22" fill="${P.pink}" fill-opacity="0.2" stroke="${P.pink}"/>${text(190, 132, "連結でない", P.pink, 'font-size="11"')}`);
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------
// 名前ごとの図（数直線：区間・上界・最大元）

function numberLine(key: string, segments: { from: number; to: number; closedL: boolean; closedR: boolean; color: string; label: string }[], points: { x: number; label: string; color: string }[], caption: string): Figure {
  const W = 320;
  const H = 110;
  const sx = (v: number) => 20 + v * 2.8; // 0..100 → 20..300
  let body = `<line x1="14" y1="58" x2="306" y2="58" stroke="${P.line}" stroke-width="1.5"/>`;
  for (const s of segments) {
    body += `<line x1="${sx(s.from)}" y1="58" x2="${sx(s.to)}" y2="58" stroke="${s.color}" stroke-width="6" stroke-linecap="butt"/>`;
    for (const [v, closed] of [[s.from, s.closedL], [s.to, s.closedR]] as const) {
      if (v <= 0 || v >= 100) continue;
      body += `<circle cx="${sx(v)}" cy="58" r="5.5" fill="${closed ? s.color : P.bg}" stroke="${s.color}" stroke-width="2"/>`;
    }
    body += text(sx((s.from + s.to) / 2) - 3.5 * s.label.length, 38, s.label, s.color, 'font-size="12"');
  }
  for (const p of points) body += dot(sx(p.x), 58, p.color, 4.5) + text(sx(p.x) - 4, 84, p.label, p.color);
  return fig(key, W, H, body, caption);
}

export function nameFigure(name: string): Figure | null {
  const n = name.replace(/^Set\./, "");
  if (n === "Iio") return numberLine("name:Iio", [{ from: 0, to: 60, closedL: false, closedR: false, color: P.blue, label: "Iio a = (−∞, a)" }], [{ x: 60, label: "a", color: P.fg }], "a は含まない（< なので）");
  if (n === "Iic") return numberLine("name:Iic", [{ from: 0, to: 60, closedL: false, closedR: true, color: P.blue, label: "Iic a = (−∞, a]" }], [], "a を含む（≤ なので）");
  if (n === "Ioo" || n === "Icc" || n === "Ico" || n === "Ioc") {
    const L = n[1] === "c";
    const R = n[2] === "c";
    return numberLine(`name:${n}`, [{ from: 25, to: 70, closedL: L, closedR: R, color: P.blue, label: `${L ? "[" : "("}a, b${R ? "]" : ")"}` }], [], "黒丸は端を含む、白丸は含まない");
  }
  if (n === "upperBounds" || n === "IsGreatest" || n === "IsLUB" || n === "IsLeast" || n === "lowerBounds") {
    const upper = n !== "IsLeast" && n !== "lowerBounds";
    return numberLine(
      `name:${n}`,
      upper
        ? [{ from: 15, to: 55, closedL: true, closedR: true, color: P.blue, label: "S" }, { from: 55, to: 100, closedL: true, closedR: false, color: P.green, label: "upperBounds S" }]
        : [{ from: 0, to: 40, closedL: false, closedR: true, color: P.green, label: "lowerBounds S" }, { from: 40, to: 80, closedL: true, closedR: true, color: P.blue, label: "S" }],
      upper ? [{ x: 55, label: n === "IsGreatest" ? "a（最大元）" : "a", color: P.yellow }] : [{ x: 40, label: "a（最小元）", color: P.yellow }],
      upper ? "上界は S のどの元よりも大きいか等しい。最大元は S の中にある上界" : "下界は S のどの元よりも小さいか等しい",
    );
  }
  return null;
}

// ---------------------------------------------------------------------------
// 教材ごとの図（全容の定理の下に出す）

export function lessonFigure(lesson: Lesson): Figure | null {
  const id = lesson.content.id;
  if (id === "fisher-lda") {
    // 二つのクラスの点と、射影の向き w（決まった例の点。実データではない）
    const c0 = [[70, 60], [85, 48], [95, 70], [60, 78], [110, 55], [80, 88]];
    const c1 = [[190, 100], [205, 85], [220, 110], [180, 120], [235, 95], [210, 125]];
    let body = arrowDef("fisheraw", P.yellow);
    body += c0.map(([x, y]) => dot(x!, y!, P.blue, 4)).join("") + c1.map(([x, y]) => dot(x!, y!, P.pink, 4)).join("");
    body += `<line x1="40" y1="40" x2="270" y2="140" stroke="${P.yellow}" stroke-width="1.6" marker-end="url(#fisheraw)"/>`;
    body += text(272, 150, "w", P.yellow, 'font-weight="bold"');
    body += dot(86, 66, P.blue, 6) + text(70, 30, "μ₀", P.blue) + dot(207, 106, P.pink, 6) + text(222, 76, "μ₁", P.pink);
    body += text(16, 168, "w の向きに射影すると、二つのクラスがよく分かれる", P.dim, 'font-size="11"');
    return fig("lesson:fisher-lda", 320, 176, body, "点は例（実データではない）");
  }
  if (id === "metropolis-hastings") {
    let body = arrowDef("mhaf", P.green) + arrowDef("mhab", P.pink);
    body += `<circle cx="70" cy="80" r="34" fill="${P.blue}" fill-opacity="0.2" stroke="${P.blue}"/><circle cx="250" cy="80" r="34" fill="${P.blue}" fill-opacity="0.2" stroke="${P.blue}"/>`;
    body += text(64, 84, "x", P.fg, 'font-size="15"') + text(244, 84, "y", P.fg, 'font-size="15"');
    body += `<path d="M104,66 C150,40 170,40 214,66" fill="none" stroke="${P.green}" stroke-width="1.8" marker-end="url(#mhaf)"/>`;
    body += `<path d="M216,96 C170,122 150,122 106,96" fill="none" stroke="${P.pink}" stroke-width="1.8" marker-end="url(#mhab)"/>`;
    body += text(92, 32, "π(x) q(x→y) α(x, y)", P.green, 'font-size="12"') + text(92, 142, "π(y) q(y→x) α(y, x)", P.pink, 'font-size="12"');
    body += text(150, 86, "=", P.yellow, 'font-size="18"');
    body += text(40, 166, "両向きの流れが等しい（どちらも重みの小さいほう）", P.dim, 'font-size="11"');
    return fig("lesson:metropolis-hastings", 320, 176, body, "流れの直観の図（証明ではない）");
  }
  return null;
}

/** 手ごとの図：教材の図（ベン図・棒グラフ）に、その手で注目する領域を色付けしたもの */
export function stepFigure(lesson: Lesson, stepIndex: number): Figure | null {
  const d = lesson.content.diagram;
  const s = lesson.steps[stepIndex];
  if (!s) return null;
  if (d.kind === "venn") return vennFigure(d.sets, d.universe, s.content.diagramRegions, s.content.point);
  if (d.kind === "bars") return barsFigure(d.edges, d.samples, d.unit, s.content.diagramRegions);
  return null;
}

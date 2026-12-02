/**
 * 図の部品：種類と数値（FigureSpec）から SVG の本体を作る。統計（ヒストグラム・散布図・確率密度・箱ひげ図）、
 * グラフ（関数・点列の収束・点と矢印）、集合と位相（3 集合のベン図・数直線・写像・ハッセ図・球と近傍）。
 * 2 集合のベン図と、自由に描く svg は figures.ts が扱う。
 */
import { compileExpr } from "./expr.ts";
import { dot, esc, P } from "./figureDraw.ts";
import type { DistFamily, FigureColor, FigureSpec } from "./types.ts";

type Spec = Exclude<FigureSpec, { kind: "venn" } | { kind: "svg" }>;
const col = (c: FigureColor | undefined, def: FigureColor) => P[c ?? def];
const GROUP: FigureColor[] = ["blue", "pink", "green", "yellow"];
const t = (x: number, y: number, s: string, color: string = P.fg, size = 12, anchor = "start") =>
  `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" fill="${color}" font-size="${size}" text-anchor="${anchor}">${esc(s)}</text>`;
const fmt = (v: number) => (Math.abs(v) >= 100 || Number.isInteger(v) ? String(Math.round(v)) : String(Number(v.toPrecision(3))));
const marker = (id: string, color: string) =>
  `<marker id="${id}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="${color}"/></marker>`;

/** 切りのよい目盛り（1・2・5 × 10 のべき）を 4〜6 個 */
function niceTicks(lo: number, hi: number): number[] {
  const raw = (hi - lo) / 4 || 1;
  const p = 10 ** Math.floor(Math.log10(raw));
  const steps = [0.5, 1, 2, 5, 10].map((m) => m * p);
  const ticks = (step: number) => {
    const out: number[] = [];
    for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-9; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : Number(v.toPrecision(12)));
    return out;
  };
  // 刻みは raw 以上で最小のもの。ただし端の位置しだいで目盛りが 3 つ未満になるなら、一段細かくする
  let i = steps.findIndex((v) => v >= raw);
  while (i > 0 && ticks(steps[i]!).length < 3) i--;
  return ticks(steps[i]!);
}

/** 図の右上の凡例（文字の下に地の色を敷いて、点や線と重なっても読めるように） */
function legend(x: number, y: number, s: string, color: string, size = 12): string {
  const w = [...s].reduce((a, ch) => a + (/[ -~]/.test(ch) ? 0.6 : 1) * size, 0) + 6;
  return `<rect x="${(x - w + 3).toFixed(1)}" y="${(y - size + 1).toFixed(1)}" width="${w.toFixed(1)}" height="${size + 4}" rx="3" fill="${P.bg}" fill-opacity="0.8"/>` + t(x, y, s, color, size, "end");
}

/** 座標軸付きの描画の枠。xticks を渡せばその値に目盛り（ヒストグラムの境界など） */
function plot(x: [number, number], y: [number, number], W = 320, H = 170, xticks?: number[]) {
  const L = 36, R = 12, T = 12, B = 24;
  const sx = (v: number) => L + ((v - x[0]) / (x[1] - x[0] || 1)) * (W - L - R);
  const sy = (v: number) => H - B - ((v - y[0]) / (y[1] - y[0] || 1)) * (H - T - B);
  let axes = `<line x1="${L}" y1="${H - B}" x2="${W - R}" y2="${H - B}" stroke="${P.line}"/><line x1="${L}" y1="${T}" x2="${L}" y2="${H - B}" stroke="${P.line}"/>`;
  for (const xv of xticks ?? niceTicks(x[0], x[1])) axes += t(sx(xv), H - B + 14, fmt(xv), P.dim, 10, "middle");
  for (const yv of niceTicks(y[0], y[1])) axes += t(L - 4, sy(yv) + 3, fmt(yv), P.dim, 10, "end");
  return { sx, sy, axes, W, H, L, R, T, B };
}

function range(vals: number[], pad = 0.08): [number, number] {
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const d = hi - lo || Math.abs(hi) || 1;
  return [lo - d * pad, hi + d * pad];
}

/** 曲線を折れ線にする（範囲外・計算できない点で線を切る） */
function curvePath(f: (v: number) => number, x: [number, number], y: [number, number], sx: (v: number) => number, sy: (v: number) => number, n = 240): string {
  let d = "";
  let pen = false;
  for (let i = 0; i <= n; i++) {
    const xv = x[0] + ((x[1] - x[0]) * i) / n;
    const yv = f(xv);
    if (!Number.isFinite(yv) || yv < y[0] - (y[1] - y[0]) || yv > y[1] + (y[1] - y[0])) {
      pen = false;
      continue;
    }
    d += `${pen ? "L" : "M"}${sx(xv).toFixed(1)},${sy(yv).toFixed(1)} `;
    pen = true;
  }
  return d;
}

/** log Γ(x)（x > 0。Lanczos の近似） */
export function logGamma(x: number): number {
  if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - logGamma(1 - x);
  const g = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  const z = x - 1;
  let a = g[0]!;
  for (let i = 1; i < 9; i++) a += g[i]! / (z + i);
  const tt = z + 7.5;
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(tt) - tt + Math.log(a);
}

/** 確率密度。gamma は形 a・率 r、chisq は自由度 k（= 形 k/2・率 1/2 のガンマ） */
export function pdf(d: { family: DistFamily; params: number[] }): (v: number) => number {
  const [a = 0, b = 1] = d.params;
  const gammaPdf = (shape: number, rate: number) => (v: number) => (v > 0 ? Math.exp(shape * Math.log(rate) - logGamma(shape) + (shape - 1) * Math.log(v) - rate * v) : 0);
  switch (d.family) {
    case "normal":
      return (v) => Math.exp(-((v - a) ** 2) / (2 * b * b)) / (b * Math.sqrt(2 * Math.PI));
    case "uniform":
      return (v) => (v >= a && v <= b ? 1 / (b - a) : 0);
    case "exponential":
      return (v) => (v >= 0 ? a * Math.exp(-a * v) : 0); // 率 a
    case "chisq":
      return gammaPdf(a / 2, 0.5);
    case "gamma":
      return gammaPdf(a, b);
  }
}

/** 種から決まる一様乱数（mulberry32）。同じ種なら同じ列 */
function rng(seed: number): () => number {
  let x = seed >>> 0 || 1;
  return () => {
    x = (x + 0x6d2b79f5) >>> 0;
    let z = x;
    z = Math.imul(z ^ (z >>> 15), z | 1);
    z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
    return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
  };
}

/** 分布から 1 つ引く関数 */
export function sampler(d: { family: DistFamily; params: number[] }, seed: number): () => number {
  const u = rng(seed);
  const uo = () => Math.max(u(), 1e-12);
  const normal = () => Math.sqrt(-2 * Math.log(uo())) * Math.cos(2 * Math.PI * u());
  // ガンマ（形 k・率 1）：Marsaglia と Tsang の方法。形が 1 未満なら U^(1/k) を掛ける
  const gamma1 = (k: number): number => {
    if (k < 1) return gamma1(k + 1) * uo() ** (1 / k);
    const dd = k - 1 / 3, c = 1 / Math.sqrt(9 * dd);
    for (;;) {
      const z = normal(), v = (1 + c * z) ** 3;
      if (v > 0 && Math.log(uo()) < 0.5 * z * z + dd - dd * v + dd * Math.log(v)) return dd * v;
    }
  };
  const [a = 0, b = 1] = d.params;
  switch (d.family) {
    case "normal":
      return () => a + b * normal();
    case "uniform":
      return () => a + (b - a) * u();
    case "exponential":
      return () => -Math.log(uo()) / a;
    case "chisq":
      return () => 2 * gamma1(a / 2);
    case "gamma":
      return () => gamma1(a) / b;
  }
}

/** 標本 xs の統計量 */
function statOf(stat: "sum" | "mean" | "sumsq" | "max" | "min" | "var", xs: number[]): number {
  const n = xs.length;
  const sum = xs.reduce((p, v) => p + v, 0);
  switch (stat) {
    case "sum":
      return sum;
    case "mean":
      return sum / n;
    case "sumsq":
      return xs.reduce((p, v) => p + v * v, 0);
    case "max":
      return Math.max(...xs);
    case "min":
      return Math.min(...xs);
    case "var": {
      const m = sum / n;
      return xs.reduce((p, v) => p + (v - m) ** 2, 0) / Math.max(1, n - 1);
    }
  }
}

/** 共分散行列 cov の楕円（中心 c、k 倍の標準偏差）の点列 */
function ellipsePoints(c: [number, number], cov: [[number, number], [number, number]], k: number, n = 72): [number, number][] {
  const [[sxx, sxy], [, syy]] = cov;
  const tr = sxx + syy, det = sxx * syy - sxy * sxy;
  const disc = Math.sqrt(Math.max(0, (tr * tr) / 4 - det));
  const l1 = Math.max(0, tr / 2 + disc), l2 = Math.max(0, tr / 2 - disc);
  const th = Math.abs(sxy) < 1e-12 ? (sxx >= syy ? 0 : Math.PI / 2) : Math.atan2(l1 - sxx, sxy);
  const out: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const a = (2 * Math.PI * i) / n;
    const ex = k * Math.sqrt(l1) * Math.cos(a), ey = k * Math.sqrt(l2) * Math.sin(a);
    out.push([c[0] + ex * Math.cos(th) - ey * Math.sin(th), c[1] + ex * Math.sin(th) + ey * Math.cos(th)]);
  }
  return out;
}

/** 上三角の (i, j)（i ≤ j）が、行ごとに並べた成分の何番目か */
function upperIndex(i: number, j: number, p: number): number {
  return i * p - (i * (i - 1)) / 2 + (j - i);
}

/** A = RᵀR（R は上三角）の、上三角の成分どうしのヤコビアン |∂A/∂R| を中心差分で求める */
export function cholJacobianNumeric(r: number[], p: number): number {
  const m = r.length;
  const aOf = (v: number[]) => {
    const out: number[] = [];
    for (let i = 0; i < p; i++)
      for (let j = i; j < p; j++) {
        let s = 0;
        for (let k = 0; k <= i; k++) s += v[upperIndex(k, i, p)]! * v[upperIndex(k, j, p)]!;
        out.push(s);
      }
    return out;
  };
  const h = 1e-6;
  const J: number[][] = Array.from({ length: m }, () => new Array<number>(m).fill(0));
  for (let c = 0; c < m; c++) {
    const up = [...r], dn = [...r];
    up[c]! += h;
    dn[c]! -= h;
    const a1 = aOf(up), a0 = aOf(dn);
    for (let row = 0; row < m; row++) J[row]![c] = (a1[row]! - a0[row]!) / (2 * h);
  }
  // 行列式（部分ピボットのガウス消去）
  let det = 1;
  for (let c = 0; c < m; c++) {
    let piv = c;
    for (let row = c + 1; row < m; row++) if (Math.abs(J[row]![c]!) > Math.abs(J[piv]![c]!)) piv = row;
    if (Math.abs(J[piv]![c]!) < 1e-14) return 0;
    if (piv !== c) [J[piv], J[c]] = [J[c]!, J[piv]!], (det = -det);
    det *= J[c]![c]!;
    for (let row = c + 1; row < m; row++) {
      const f = J[row]![c]! / J[c]![c]!;
      for (let k = c; k < m; k++) J[row]![k]! -= f * J[c]![k]!;
    }
  }
  return Math.abs(det);
}

function quantile(sorted: number[], q: number): number {
  const p = (sorted.length - 1) * q;
  const lo = Math.floor(p);
  return sorted[lo]! + (sorted[Math.min(sorted.length - 1, lo + 1)]! - sorted[lo]!) * (p - lo);
}

/** 種類ごとの SVG の本体と大きさ。u は図の中の ID の前置き（図ごとに別） */
export function renderSpec(s: Spec, u: string): { w: number; h: number; body: string } {
  switch (s.kind) {
    case "venn3": {
      const W = 320, H = 190;
      const c = { a: [128, 74], b: [192, 74], c: [160, 128] } as const;
      const r = 52;
      const circle = (k: "a" | "b" | "c", extra = "") => `<circle cx="${c[k][0]}" cy="${c[k][1]}" r="${r}" ${extra}/>`;
      let defs = "";
      for (const k of ["a", "b", "c"] as const) {
        defs += `<clipPath id="${u}c${k}">${circle(k)}</clipPath><mask id="${u}n${k}"><rect width="${W}" height="${H}" fill="white"/>${circle(k, 'fill="black"')}</mask>`;
      }
      let fills = "";
      for (const reg of s.regions) {
        const inSet = reg === "outside" ? [] : (reg.split("") as ("a" | "b" | "c")[]);
        let g = `<rect x="10" y="8" width="${W - 20}" height="${H - 16}" fill="${P.yellow}" fill-opacity="0.42"/>`;
        for (const k of ["a", "b", "c"] as const) g = inSet.includes(k) ? `<g clip-path="url(#${u}c${k})">${g}</g>` : `<g mask="url(#${u}n${k})">${g}</g>`;
        fills += g;
      }
      const body = `<defs>${defs}</defs><rect x="10" y="8" width="${W - 20}" height="${H - 16}" rx="6" fill="none" stroke="${P.line}"/>${fills}`
        + circle("a", `fill="none" stroke="${P.blue}" stroke-width="1.6"`) + circle("b", `fill="none" stroke="${P.green}" stroke-width="1.6"`) + circle("c", `fill="none" stroke="${P.pink}" stroke-width="1.6"`)
        + t(74, 34, s.sets[0], P.blue, 14) + t(240, 34, s.sets[1], P.green, 14) + t(214, 182, s.sets[2], P.pink, 14) + (s.universe ? t(18, H - 14, s.universe, P.dim) : "");
      return { w: W, h: H, body };
    }
    case "numberline": {
      const W = 320, H = 100;
      const sx = (v: number) => 18 + ((v - s.range[0]) / (s.range[1] - s.range[0] || 1)) * 284;
      let body = `<line x1="10" y1="54" x2="310" y2="54" stroke="${P.line}" stroke-width="1.5"/>`;
      for (const g of s.segments) {
        const c = col(g.color, "blue");
        body += `<line x1="${sx(g.from)}" y1="54" x2="${sx(g.to)}" y2="54" stroke="${c}" stroke-width="6"/>`;
        const [cl, cr] = g.closed ?? [true, true];
        for (const [v, closed] of [[g.from, cl], [g.to, cr]] as const) {
          if (v <= s.range[0] || v >= s.range[1]) continue;
          body += `<circle cx="${sx(v)}" cy="54" r="5.5" fill="${closed ? c : P.bg}" stroke="${c}" stroke-width="2"/>`;
        }
        if (g.label) body += t((sx(g.from) + sx(g.to)) / 2, 34, g.label, c, 12, "middle");
      }
      for (const p of s.points ?? []) body += dot(sx(p.x), 54, col(p.color, "yellow"), 4.5) + (p.label ? t(sx(p.x), 80, p.label, col(p.color, "yellow"), 12, "middle") : "");
      return { w: W, h: H, body };
    }
    case "map": {
      const W = 320, H = 180;
      const pos = (i: number, n: number, cx: number) => [cx, 36 + (i * 110) / Math.max(1, n - 1)] as const;
      let body = `<defs>${marker(`${u}m`, P.dim)}</defs>`
        + `<ellipse cx="80" cy="92" rx="56" ry="76" fill="${P.blue}" fill-opacity="0.14" stroke="${P.blue}"/><ellipse cx="240" cy="92" rx="56" ry="76" fill="${P.green}" fill-opacity="0.14" stroke="${P.green}"/>`
        + t(80, 12, s.from.label, P.blue, 13, "middle") + t(240, 12, s.to.label, P.green, 13, "middle") + (s.name ? t(160, 12, s.name, P.dim, 12, "middle") : "");
      s.from.items.forEach((lab, i) => {
        const [x, y] = pos(i, s.from.items.length, 80);
        const hot = s.highlightFrom?.includes(i);
        body += dot(x, y, hot ? P.yellow : P.fg, hot ? 5 : 3.5) + t(x - 10, y + 4, lab, hot ? P.yellow : P.fg, 11, "end");
      });
      s.to.items.forEach((lab, j) => {
        const [x, y] = pos(j, s.to.items.length, 240);
        const hot = s.highlightTo?.includes(j);
        body += dot(x, y, hot ? P.yellow : P.fg, hot ? 5 : 3.5) + t(x + 10, y + 4, lab, hot ? P.yellow : P.fg, 11);
      });
      for (const [i, j] of s.arrows) {
        const [x1, y1] = pos(i, s.from.items.length, 80);
        const [x2, y2] = pos(j, s.to.items.length, 240);
        body += `<line x1="${x1 + 6}" y1="${y1}" x2="${x2 - 8}" y2="${y2}" stroke="${P.dim}" stroke-width="1.3" marker-end="url(#${u}m)"/>`;
      }
      return { w: W, h: H, body };
    }
    case "hasse": {
      const W = 320, H = 40 + s.levels.length * 44;
      const at = new Map<string, [number, number]>();
      s.levels.forEach((lv, i) => lv.forEach((name, j) => at.set(name, [((j + 1) * W) / (lv.length + 1), H - 24 - i * 44])));
      let body = s.edges.map(([a, b]) => (at.get(a) && at.get(b) ? `<line x1="${at.get(a)![0]}" y1="${at.get(a)![1]}" x2="${at.get(b)![0]}" y2="${at.get(b)![1]}" stroke="${P.line}" stroke-width="1.3"/>` : "")).join("");
      for (const [name, [x, y]] of at) {
        const hot = s.highlight?.includes(name);
        const w = Math.max(30, name.length * 7 + 12);
        body += `<rect x="${x - w / 2}" y="${y - 11}" width="${w}" height="22" rx="4" fill="${P.bg}" stroke="${hot ? P.yellow : P.blue}"/>` + t(x, y + 4, name, hot ? P.yellow : P.fg, 11, "middle");
      }
      return { w: W, h: H, body };
    }
    case "balls": {
      const W = 320, H = 170;
      // 横 0〜200・縦 0〜100 の平面を、縦横同じ倍率で（円が円に見えるように）
      const X = (v: number) => 10 + v * 1.5;
      const Y = (v: number) => 10 + v * 1.5;
      let body = "";
      for (const b of s.balls) {
        const c = col(b.color, "blue");
        body += `<circle cx="${X(b.center[0])}" cy="${Y(b.center[1])}" r="${b.r * 1.5}" fill="${c}" fill-opacity="0.16" stroke="${c}" stroke-width="1.6"${b.dashed === false ? "" : ' stroke-dasharray="6 4"'}/>`;
        if (b.label) body += t(X(b.center[0]) + b.r * 1.1, Y(b.center[1]) - b.r * 1.1, b.label, c, 12);
      }
      for (const g of s.segments ?? []) body += `<line x1="${X(g.from[0])}" y1="${Y(g.from[1])}" x2="${X(g.to[0])}" y2="${Y(g.to[1])}" stroke="${col(g.color, "yellow")}" stroke-width="1.4"/>` + (g.label ? t((X(g.from[0]) + X(g.to[0])) / 2, (Y(g.from[1]) + Y(g.to[1])) / 2 - 5, g.label, col(g.color, "yellow"), 11, "middle") : "");
      for (const p of s.points ?? []) body += dot(X(p.at[0]), Y(p.at[1]), col(p.color, "fg"), 4) + (p.label ? t(X(p.at[0]) + 7, Y(p.at[1]) - 5, p.label, col(p.color, "fg"), 12) : "");
      return { w: W, h: H, body };
    }
    case "graph": {
      const W = 320, H = 170;
      const X = (v: number) => 24 + v * 2.72;
      const Y = (v: number) => 20 + v * 1.3;
      const at = new Map(s.nodes.map((n) => [n.id, [X(n.at[0]), Y(n.at[1])] as const]));
      const colors = [...new Set(s.edges.map((e) => col(e.color, "dim")))];
      let body = `<defs>${colors.map((c, i) => marker(`${u}g${i}`, c)).join("")}</defs>`;
      for (const e of s.edges) {
        const a = at.get(e.from);
        const b = at.get(e.to);
        if (!a || !b) continue;
        const c = col(e.color, "dim");
        const mi = colors.indexOf(c);
        const dx = b[0] - a[0], dy = b[1] - a[1];
        const len = Math.hypot(dx, dy) || 1;
        const sx = a[0] + (dx / len) * 22, sy = a[1] + (dy / len) * 22, ex = b[0] - (dx / len) * 24, ey = b[1] - (dy / len) * 24;
        const k = (e.bend ?? 0) * len * 0.4;
        const cx = (sx + ex) / 2 - (dy / len) * k, cy = (sy + ey) / 2 + (dx / len) * k;
        body += `<path d="M${sx.toFixed(1)},${sy.toFixed(1)} Q${cx.toFixed(1)},${cy.toFixed(1)} ${ex.toFixed(1)},${ey.toFixed(1)}" fill="none" stroke="${c}" stroke-width="1.6" marker-end="url(#${u}g${mi})"/>`;
        if (e.label) body += t(cx, cy - 4, e.label, c, 11, "middle");
      }
      for (const n of s.nodes) {
        const [x, y] = at.get(n.id)!;
        const c = col(n.color, "blue");
        body += `<circle cx="${x}" cy="${y}" r="20" fill="${c}" fill-opacity="0.2" stroke="${c}" stroke-width="1.5"/>` + t(x, y + 5, n.label ?? n.id, P.fg, 14, "middle");
      }
      return { w: W, h: H, body };
    }
    case "function": {
      const fs = s.curves.map((c) => compileExpr(c.expr));
      let y = s.y;
      if (!y) {
        const vals = fs.flatMap((f) => Array.from({ length: 81 }, (_, i) => f(s.x[0] + ((s.x[1] - s.x[0]) * i) / 80)).filter(Number.isFinite));
        y = range([...vals, 0]);
      }
      const p = plot(s.x, y);
      let body = `<defs><clipPath id="${u}area"><rect x="${p.L}" y="${p.T}" width="${p.W - p.L - p.R}" height="${p.H - p.T - p.B}"/></clipPath></defs>` + p.axes;
      if (s.shade) {
        const f = compileExpr(s.shade.expr);
        const n = 80;
        let d = `M${p.sx(s.shade.from)},${p.sy(Math.max(y[0], 0))} `;
        for (let i = 0; i <= n; i++) {
          const xv = s.shade.from + ((s.shade.to - s.shade.from) * i) / n;
          d += `L${p.sx(xv).toFixed(1)},${p.sy(f(xv)).toFixed(1)} `;
        }
        d += `L${p.sx(s.shade.to)},${p.sy(Math.max(y[0], 0))} Z`;
        body += `<path d="${d}" fill="${col(s.shade.color, "yellow")}" fill-opacity="0.35" clip-path="url(#${u}area)"/>`;
      }
      if (y[0] < 0 && y[1] > 0) body += `<line x1="${p.L}" y1="${p.sy(0)}" x2="${p.W - p.R}" y2="${p.sy(0)}" stroke="${P.line}" stroke-dasharray="3 3"/>`;
      s.curves.forEach((c, i) => {
        const cc = col(c.color, GROUP[i % GROUP.length]!);
        body += `<path d="${curvePath(fs[i]!, s.x, y!, p.sx, p.sy)}" fill="none" stroke="${cc}" stroke-width="2" clip-path="url(#${u}area)"/>`;
        if (c.label) body += t(p.W - p.R - 4, p.T + 12 + i * 15, c.label, cc, 12, "end");
      });
      for (const v of s.vlines ?? []) body += `<line x1="${p.sx(v.x)}" y1="${p.T}" x2="${p.sx(v.x)}" y2="${p.H - p.B}" stroke="${col(v.color, "pink")}" stroke-dasharray="4 3"/>` + (v.label ? t(p.sx(v.x) + 4, p.T + 10, v.label, col(v.color, "pink"), 11) : "");
      for (const q of s.points ?? []) body += dot(p.sx(q.x), p.sy(q.y), col(q.color, "yellow"), 4.5) + (q.label ? t(p.sx(q.x) + 7, p.sy(q.y) - 6, q.label, col(q.color, "yellow"), 11) : "");
      return { w: p.W, h: p.H, body };
    }
    case "sequence": {
      const n = s.n ?? (s.terms?.length || 20);
      const f = s.expr ? compileExpr(s.expr, "n") : undefined;
      const terms = s.terms ?? Array.from({ length: n }, (_, i) => f!(i + 1));
      const eps = s.eps ?? 0;
      const y = range([...terms, s.limit + eps, s.limit - eps]);
      const p = plot([0, terms.length + 1], y, 320, 170, niceTicks(1, terms.length).filter((v) => Number.isInteger(v) && v >= 1));
      let body = p.axes;
      if (eps > 0) body += `<rect x="${p.L}" y="${p.sy(s.limit + eps)}" width="${p.W - p.L - p.R}" height="${p.sy(s.limit - eps) - p.sy(s.limit + eps)}" fill="${P.yellow}" fill-opacity="0.18"/>` + t(p.W - p.R - 2, p.sy(s.limit + eps) - 3, "ε", P.yellow, 11, "end");
      body += `<line x1="${p.L}" y1="${p.sy(s.limit)}" x2="${p.W - p.R}" y2="${p.sy(s.limit)}" stroke="${P.yellow}" stroke-dasharray="4 3"/>` + t(p.L + 4, p.sy(s.limit) - 4, s.label ?? `L = ${fmt(s.limit)}`, P.yellow, 11);
      terms.forEach((v, i) => (body += dot(p.sx(i + 1), p.sy(v), eps > 0 && Math.abs(v - s.limit) < eps ? P.green : P.blue, 3.5)));
      return { w: p.W, h: p.H, body };
    }
    case "density": {
      const fs = s.dists.map(pdf);
      const top = Math.max(...fs.flatMap((f) => Array.from({ length: 121 }, (_, i) => f(s.x[0] + ((s.x[1] - s.x[0]) * i) / 120))));
      const y: [number, number] = [0, top * 1.12 || 1];
      const p = plot(s.x, y);
      let body = p.axes;
      if (s.shade && fs[s.shade.dist]) {
        const f = fs[s.shade.dist]!;
        const n = 80;
        let d = `M${p.sx(s.shade.from)},${p.sy(0)} `;
        for (let i = 0; i <= n; i++) {
          const xv = s.shade.from + ((s.shade.to - s.shade.from) * i) / n;
          d += `L${p.sx(xv).toFixed(1)},${p.sy(f(xv)).toFixed(1)} `;
        }
        body += `<path d="${d}L${p.sx(s.shade.to)},${p.sy(0)} Z" fill="${col(s.shade.color, "yellow")}" fill-opacity="0.4"/>`;
      }
      s.dists.forEach((d, i) => {
        const c = col(d.color, GROUP[i % GROUP.length]!);
        body += `<path d="${curvePath(fs[i]!, s.x, y, p.sx, p.sy)}" fill="none" stroke="${c}" stroke-width="2"/>`;
        if (d.label) body += t(p.W - p.R - 4, p.T + 12 + i * 15, d.label, c, 12, "end");
      });
      return { w: p.W, h: p.H, body };
    }
    case "histogram": {
      const n = s.edges.length - 1;
      const counts = s.counts ?? Array.from({ length: n }, (_, i) => (s.samples ?? []).filter((v) => v >= s.edges[i]! && v < s.edges[i + 1]!).length);
      const p = plot([s.edges[0]!, s.edges[n]!], [0, Math.max(1, ...counts) * 1.15], 320, 170, s.edges);
      let body = p.axes;
      counts.forEach((c, i) => {
        const x1 = p.sx(s.edges[i]!), x2 = p.sx(s.edges[i + 1]!);
        const hot = s.highlight?.includes(i);
        body += `<rect x="${x1 + 1}" y="${p.sy(c)}" width="${Math.max(1, x2 - x1 - 2)}" height="${p.sy(0) - p.sy(c)}" fill="${hot ? P.yellow : P.blue}" fill-opacity="${hot ? 0.85 : 0.5}"/>`;
      });
      if (s.xlabel) body += t(p.W - p.R, p.H - 2, s.xlabel, P.dim, 10, "end");
      return { w: p.W, h: p.H, body };
    }
    case "scatter": {
      const xs = s.points.map((q) => q.x), ys = s.points.map((q) => q.y);
      if (s.arrow) xs.push(s.arrow.from[0], s.arrow.to[0]), ys.push(s.arrow.from[1], s.arrow.to[1]);
      const ells = (s.ellipses ?? []).map((e) => ({ e, pts: ellipsePoints(e.center, e.cov, e.scale ?? 2) }));
      for (const { pts } of ells) for (const [ex, ey] of pts) xs.push(ex), ys.push(ey);
      const p = plot(range(xs), range(ys));
      let body = `<defs>${marker(`${u}a`, P.yellow)}<clipPath id="${u}area"><rect x="${p.L}" y="${p.T}" width="${p.W - p.L - p.R}" height="${p.H - p.T - p.B}"/></clipPath></defs>` + p.axes;
      ells.forEach(({ e, pts }, i) => {
        const c = col(e.color, i === 0 ? "yellow" : "green");
        body += `<path d="${pts.map(([ex, ey], j) => `${j ? "L" : "M"}${p.sx(ex).toFixed(1)},${p.sy(ey).toFixed(1)}`).join(" ")} Z" fill="none" stroke="${c}" stroke-width="1.8"${e.dashed ? ' stroke-dasharray="5 4"' : ""}/>`;
      });
      if (s.line) {
        const [x0, x1] = range(xs, 0);
        body += `<line x1="${p.sx(x0)}" y1="${p.sy(s.line.slope * x0 + s.line.intercept)}" x2="${p.sx(x1)}" y2="${p.sy(s.line.slope * x1 + s.line.intercept)}" stroke="${P.yellow}" stroke-width="1.6" clip-path="url(#${u}area)"/>`;
        if (s.line.label) body += t(p.sx(x1) - 4, p.sy(s.line.slope * x1 + s.line.intercept) - 6, s.line.label, P.yellow, 11, "end");
      }
      for (const q of s.points) body += dot(p.sx(q.x), p.sy(q.y), col(undefined, GROUP[(q.group ?? 0) % GROUP.length]!), 3.5);
      if (s.means) {
        const groups = [...new Set(s.points.map((q) => q.group ?? 0))];
        for (const g of groups) {
          const ps = s.points.filter((q) => (q.group ?? 0) === g);
          const mx = ps.reduce((a, q) => a + q.x, 0) / ps.length, my = ps.reduce((a, q) => a + q.y, 0) / ps.length;
          const c = P[GROUP[g % GROUP.length]!];
          body += `<circle cx="${p.sx(mx)}" cy="${p.sy(my)}" r="6.5" fill="none" stroke="${c}" stroke-width="2"/>` + (s.labels?.[g] ? t(p.sx(mx) + 9, p.sy(my) - 8, s.labels[g]!, c, 12) : "");
        }
      }
      ells.forEach(({ e }, i) => {
        if (e.label) body += legend(p.W - p.R - 4, p.T + 12 + i * 17, e.label, col(e.color, i === 0 ? "yellow" : "green")); // 凡例は点の上に
      });
      if (s.arrow) body += `<line x1="${p.sx(s.arrow.from[0])}" y1="${p.sy(s.arrow.from[1])}" x2="${p.sx(s.arrow.to[0])}" y2="${p.sy(s.arrow.to[1])}" stroke="${P.yellow}" stroke-width="1.8" marker-end="url(#${u}a)"/>` + (s.arrow.label ? t(p.sx(s.arrow.to[0]) + 4, p.sy(s.arrow.to[1]) + 12, s.arrow.label, P.yellow, 12) : "");
      return { w: p.W, h: p.H, body };
    }
    case "simulation": {
      const draws = Math.min(20000, s.draws ?? 4000);
      const bins = s.bins ?? 30;
      const draw = sampler(s.sample, s.seed ?? 1);
      const vals: number[] = [];
      for (let k = 0; k < draws; k++) vals.push(statOf(s.stat, Array.from({ length: Math.max(1, s.size) }, draw)));
      const [lo, hi] = s.range;
      const bw = (hi - lo) / bins;
      const counts = new Array<number>(bins).fill(0);
      for (const v of vals) {
        const b = Math.floor((v - lo) / bw);
        if (b >= 0 && b < bins) counts[b]!++;
      }
      const dens = counts.map((c) => c / (draws * bw));
      const f = s.overlay ? pdf(s.overlay) : undefined;
      const fmax = f ? Math.max(...Array.from({ length: 121 }, (_, i) => f(lo + ((hi - lo) * i) / 120)).filter(Number.isFinite)) : 0;
      const y: [number, number] = [0, Math.max(...dens, fmax) * 1.15 || 1];
      const p = plot([lo, hi], y);
      let body = p.axes;
      dens.forEach((d, i) => {
        const x1 = p.sx(lo + i * bw), x2 = p.sx(lo + (i + 1) * bw);
        body += `<rect x="${(x1 + 0.5).toFixed(1)}" y="${p.sy(d).toFixed(1)}" width="${Math.max(1, x2 - x1 - 1).toFixed(1)}" height="${(p.sy(0) - p.sy(d)).toFixed(1)}" fill="${P.yellow}" fill-opacity="0.35" stroke="${P.yellow}" stroke-width="0.6"/>`;
      });
      if (f) body += `<path d="${curvePath(f, [lo, hi], y, p.sx, p.sy)}" fill="none" stroke="${P.blue}" stroke-width="2"/>`;
      if (s.overlay?.label) body += legend(p.W - p.R - 4, p.T + 12, s.overlay.label, P.blue);
      body += legend(p.W - p.R - 4, p.T + (s.overlay?.label ? 29 : 12), `${draws} draws`, P.yellow, 11);
      if (s.xlabel) body += t(p.W - p.R, p.H - p.B - 5, s.xlabel, P.dim, 10, "end");
      return { w: p.W, h: p.H, body };
    }
    case "values": {
      const fs = s.rows.map((r) => compileExpr(r.expr, s.var));
      const d = s.digits ?? 4;
      const show = (v: number) => (Number.isFinite(v) ? String(Number(v.toPrecision(d))) : "-");
      const cw = (str: string) => [...str].reduce((a, ch) => a + (/[ -~]/.test(ch) ? 7.4 : 13), 0);
      const head = [s.varLabel ?? s.var, ...s.at.map((v) => String(v))];
      const cells = s.rows.map((r, i) => [r.label, ...s.at.map((v) => show(fs[i]!(v)))]);
      const widths = head.map((_, j) => Math.max(cw(head[j]!), ...cells.map((c) => cw(c[j]!))) + 16);
      const RH = 22, W = widths.reduce((a, b) => a + b, 0) + 2, H = RH * (cells.length + 1) + 2;
      let body = `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" fill="none" stroke="${P.line}"/>`;
      let x = 1;
      widths.forEach((w, j) => {
        if (j > 0) body += `<line x1="${x}" y1="1" x2="${x}" y2="${H - 1}" stroke="${P.line}"/>`;
        body += t(x + w - 8, 16, head[j]!, j === 0 ? P.dim : P.yellow, 12, "end");
        cells.forEach((c, i) => (body += t(x + w - 8, 16 + RH * (i + 1), c[j]!, j === 0 ? P.dim : P.fg, 12, "end")));
        x += w;
      });
      for (let i = 1; i <= cells.length; i++) body += `<line x1="1" y1="${1 + RH * i}" x2="${W - 1}" y2="${1 + RH * i}" stroke="${P.line}"/>`;
      return { w: W, h: H, body };
    }
    case "linmap": {
      const [[a, b], [c, d]] = s.matrix;
      const vs = s.vectors ?? [];
      const pts = [...vs.map((v) => v.v), vs.length >= 2 ? [vs[0]!.v[0] + vs[1]!.v[0], vs[0]!.v[1] + vs[1]!.v[1]] as [number, number] : [0, 0] as [number, number]];
      const img = (p: [number, number]): [number, number] => [a * p[0] + b * p[1], c * p[0] + d * p[1]];
      const ext = Math.max(1.2, ...pts.flatMap((p) => [...p, ...img(p)].map(Math.abs))) * 1.15;
      const PW = 170, H = 190, sc = (PW / 2 - 10) / ext;
      const panel = (ox: number, map: (p: [number, number]) => [number, number], title: string, after: boolean) => {
        const m = (p: [number, number]): [number, number] => {
          const q = map(p);
          return [ox + PW / 2 + q[0] * sc, 20 + (H - 20) / 2 - q[1] * sc];
        };
        let g = `<g clip-path="url(#${u}${after ? "b" : "a"})">`;
        const n = Math.ceil(ext * 1.6);
        for (let k = -n; k <= n; k++) {
          const [x1, y1] = m([k, -n]), [x2, y2] = m([k, n]), [x3, y3] = m([-n, k]), [x4, y4] = m([n, k]);
          const st = k === 0 ? P.dim : P.line;
          g += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${st}" stroke-opacity="0.7"/><line x1="${x3.toFixed(1)}" y1="${y3.toFixed(1)}" x2="${x4.toFixed(1)}" y2="${y4.toFixed(1)}" stroke="${st}" stroke-opacity="0.7"/>`;
        }
        const O = m([0, 0]);
        if (vs.length >= 2) {
          const ps = [[0, 0], vs[0]!.v, pts[pts.length - 1]!, vs[1]!.v].map((p) => m(p as [number, number]));
          g += `<polygon points="${ps.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ")}" fill="${P.yellow}" fill-opacity="0.15" stroke="${P.yellow}" stroke-dasharray="3 2"/>`;
          const sum = vs[0]!.label && vs[1]!.label ? `${vs[0]!.label}+${vs[1]!.label}` : "";
          if (sum) g += dot(ps[2]![0], ps[2]![1], P.yellow, 3) + t(ps[2]![0] + 4, ps[2]![1] - 4, after ? `f(${sum})` : sum, P.yellow, 11);
        }
        vs.forEach((v, i) => {
          const q = m(v.v), cc = col(v.color, GROUP[(i + 1) % GROUP.length]!);
          g += `<line x1="${O[0].toFixed(1)}" y1="${O[1].toFixed(1)}" x2="${q[0].toFixed(1)}" y2="${q[1].toFixed(1)}" stroke="${cc}" stroke-width="2"/>` + dot(q[0], q[1], cc, 3) + (v.label ? t(q[0] + 4, q[1] - 4, after ? `f(${v.label})` : v.label, cc, 11) : "");
        });
        g += dot(O[0], O[1], P.fg, 3.5) + "</g>";
        return g + t(ox + 6, 14, title, P.dim, 11);
      };
      const W = PW * 2 + 12;
      const body = `<defs><clipPath id="${u}a"><rect x="0" y="18" width="${PW}" height="${H - 18}"/></clipPath><clipPath id="${u}b"><rect x="${PW + 12}" y="18" width="${PW}" height="${H - 18}"/></clipPath></defs>` +
        panel(0, (p) => p, "before", false) + `<line x1="${PW + 6}" y1="18" x2="${PW + 6}" y2="${H}" stroke="${P.line}"/>` + panel(PW + 12, img, `after  A = [${a} ${b}; ${c} ${d}]`, true);
      return { w: W, h: H, body };
    }
    case "mcmc": {
      const f = compileExpr(s.target);
      const u01 = rng(s.seed ?? 1);
      const uo = () => Math.max(u01(), 1e-12);
      const normal = () => Math.sqrt(-2 * Math.log(uo())) * Math.cos(2 * Math.PI * u01());
      const steps = Math.min(100000, s.steps ?? 20000), burn = s.burn ?? Math.floor(steps / 10);
      let x = s.start ?? 0, fx = f(x), acc = 0;
      const [lo, hi] = s.range;
      const bins = s.bins ?? 30, bw = (hi - lo) / bins;
      const counts = new Array<number>(bins).fill(0);
      let kept = 0;
      for (let k = 0; k < steps; k++) {
        const y = x + s.step * normal(), fy = f(y);
        if (Number.isFinite(fy) && fy >= 0 && u01() * fx < fy) (x = y), (fx = fy), acc++;
        if (k >= burn) {
          kept++;
          const bi = Math.floor((x - lo) / bw);
          if (bi >= 0 && bi < bins) counts[bi]!++;
        }
      }
      // 目標の密度を、範囲の中で数値積分して正規化する
      const n = 400;
      let z = 0;
      for (let i = 0; i < n; i++) z += Math.max(0, f(lo + ((i + 0.5) * (hi - lo)) / n)) * ((hi - lo) / n);
      const g = (v: number) => Math.max(0, f(v)) / (z || 1);
      const dens = counts.map((c) => c / (Math.max(1, kept) * bw));
      const gmax = Math.max(...Array.from({ length: 121 }, (_, i) => g(lo + ((hi - lo) * i) / 120)));
      const y: [number, number] = [0, Math.max(...dens, gmax) * 1.15 || 1];
      const p = plot([lo, hi], y);
      let body = p.axes;
      dens.forEach((dd, i) => {
        const x1 = p.sx(lo + i * bw), x2 = p.sx(lo + (i + 1) * bw);
        body += `<rect x="${(x1 + 0.5).toFixed(1)}" y="${p.sy(dd).toFixed(1)}" width="${Math.max(1, x2 - x1 - 1).toFixed(1)}" height="${(p.sy(0) - p.sy(dd)).toFixed(1)}" fill="${P.yellow}" fill-opacity="0.35" stroke="${P.yellow}" stroke-width="0.6"/>`;
      });
      body += `<path d="${curvePath(g, [lo, hi], y, p.sx, p.sy)}" fill="none" stroke="${P.green}" stroke-width="2"/>`;
      body += legend(p.W - p.R - 4, p.T + 12, s.label ?? "target", P.green);
      body += legend(p.W - p.R - 4, p.T + 29, `${steps} steps, accept ${Math.round((100 * acc) / steps)}%`, P.yellow, 11);
      return { w: p.W, h: p.H, body };
    }
    case "bartlett": {
      const { n, p, j } = s;
      const draws = Math.min(20000, s.draws ?? 4000);
      const normal = sampler({ family: "normal", params: [0, 1] }, s.seed ?? 1);
      const vals: number[] = [];
      for (let t = 0; t < draws; t++) {
        // 列を一本ずつ作り、前の列への射影を引いて（Gram–Schmidt）、残りの長さの二乗が r_jj²
        const qs: number[][] = [];
        let rjj2 = 0;
        for (let c = 0; c < Math.min(j, p); c++) {
          const x = Array.from({ length: n }, normal);
          for (const q of qs) {
            const r = q.reduce((a, qi, i) => a + qi * x[i]!, 0);
            for (let i = 0; i < n; i++) x[i]! -= r * q[i]!;
          }
          const len2 = x.reduce((a, v) => a + v * v, 0);
          qs.push(x.map((v) => v / Math.sqrt(len2)));
          rjj2 = len2;
        }
        vals.push(rjj2);
      }
      const k = n - j + 1;
      const hi = Math.max(k + 5 * Math.sqrt(2 * k), 4);
      const bins = s.bins ?? 30;
      const bw = hi / bins;
      const counts = new Array<number>(bins).fill(0);
      for (const v of vals) {
        const b = Math.floor(v / bw);
        if (b >= 0 && b < bins) counts[b]!++;
      }
      const dens = counts.map((c) => c / (draws * bw));
      const f = pdf({ family: "chisq", params: [k] });
      const fmax = Math.max(...Array.from({ length: 121 }, (_, i) => f((hi * i) / 120)).filter(Number.isFinite));
      const y: [number, number] = [0, Math.max(...dens, fmax) * 1.15 || 1];
      const pl = plot([0, hi], y);
      let body = pl.axes;
      dens.forEach((d, i) => {
        const x1 = pl.sx(i * bw), x2 = pl.sx((i + 1) * bw);
        body += `<rect x="${(x1 + 0.5).toFixed(1)}" y="${pl.sy(d).toFixed(1)}" width="${Math.max(1, x2 - x1 - 1).toFixed(1)}" height="${(pl.sy(0) - pl.sy(d)).toFixed(1)}" fill="${P.yellow}" fill-opacity="0.35" stroke="${P.yellow}" stroke-width="0.6"/>`;
      });
      body += `<path d="${curvePath(f, [0, hi], y, pl.sx, pl.sy)}" fill="none" stroke="${P.blue}" stroke-width="2"/>`;
      body += legend(pl.W - pl.R - 4, pl.T + 12, `chi2 df ${k} (= n - j + 1)`, P.blue);
      body += legend(pl.W - pl.R - 4, pl.T + 29, `r_${j}${j}^2 from QR, n=${n} p=${p}, ${draws} draws`, P.yellow, 11);
      return { w: pl.W, h: pl.H, body };
    }
    case "jacobian": {
      const rows = s.samples.map((r) => {
        const pdim = Math.round((Math.sqrt(8 * r.length + 1) - 1) / 2); // 上三角の成分の数 p(p+1)/2 から p
        const numeric = cholJacobianNumeric(r, pdim);
        const diag = Array.from({ length: pdim }, (_, j) => r[upperIndex(j, j, pdim)]!);
        const formula = 2 ** pdim * diag.reduce((a, v, j) => a * Math.abs(v) ** (pdim - j), 1);
        return [`(${r.map((v) => fmt(v)).join(", ")})`, numeric.toPrecision(6), formula.toPrecision(6)];
      });
      const head = ["R (upper entries)", "numeric |dA/dR|", "2^p prod r_jj^(p+1-j)"];
      const cw = (str: string) => [...str].length * 7.4 + 16;
      const widths = head.map((h, c) => Math.max(cw(h), ...rows.map((r) => cw(r[c]!))));
      const RH = 22, W = widths.reduce((a, b) => a + b, 0) + 2, H = RH * (rows.length + 1) + 2;
      let body = `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" fill="none" stroke="${P.line}"/>`;
      let x = 1;
      widths.forEach((w, c) => {
        if (c > 0) body += `<line x1="${x}" y1="1" x2="${x}" y2="${H - 1}" stroke="${P.line}"/>`;
        body += t(x + w - 8, 16, head[c]!, P.dim, 12, "end");
        rows.forEach((r, i) => (body += t(x + w - 8, 16 + RH * (i + 1), r[c]!, c === 0 ? P.fg : P.yellow, 12, "end")));
        x += w;
      });
      for (let i = 1; i <= rows.length; i++) body += `<line x1="1" y1="${1 + RH * i}" x2="${W - 1}" y2="${1 + RH * i}" stroke="${P.line}"/>`;
      return { w: W, h: H, body };
    }
    case "boxplot": {
      const all = s.groups.flatMap((g) => g.values);
      const W = 320, H = 170;
      const y = range(all);
      const p = plot([0, s.groups.length], y, W, H);
      let body = `<line x1="${p.L}" y1="${p.H - p.B}" x2="${p.W - p.R}" y2="${p.H - p.B}" stroke="${P.line}"/><line x1="${p.L}" y1="${p.T}" x2="${p.L}" y2="${p.H - p.B}" stroke="${P.line}"/>`;
      for (const yv of niceTicks(y[0], y[1])) body += t(p.L - 4, p.sy(yv) + 3, fmt(yv), P.dim, 10, "end");
      s.groups.forEach((g, i) => {
        const v = [...g.values].sort((a, b) => a - b);
        const [mn, q1, md, q3, mx] = [v[0]!, quantile(v, 0.25), quantile(v, 0.5), quantile(v, 0.75), v[v.length - 1]!];
        const cx = p.sx(i + 0.5), bw = Math.min(50, (p.W - p.L - p.R) / s.groups.length / 2);
        const c = P[GROUP[i % GROUP.length]!];
        body += `<line x1="${cx}" y1="${p.sy(mn)}" x2="${cx}" y2="${p.sy(mx)}" stroke="${c}"/><rect x="${cx - bw / 2}" y="${p.sy(q3)}" width="${bw}" height="${p.sy(q1) - p.sy(q3)}" fill="${c}" fill-opacity="0.25" stroke="${c}"/><line x1="${cx - bw / 2}" y1="${p.sy(md)}" x2="${cx + bw / 2}" y2="${p.sy(md)}" stroke="${P.yellow}" stroke-width="2"/>` + t(cx, p.H - p.B + 14, g.label, c, 11, "middle");
      });
      return { w: W, h: H, body };
    }
  }
}

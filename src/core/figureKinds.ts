/**
 * 図の部品：種類と数値（FigureSpec）から SVG の本体を作る。統計（ヒストグラム・散布図・確率密度・箱ひげ図）、
 * グラフ（関数・点列の収束・点と矢印）、集合と位相（3 集合のベン図・数直線・写像・ハッセ図・球と近傍）。
 * 2 集合のベン図と、自由に描く svg は figures.ts が扱う。
 */
import { compileExpr } from "./expr.ts";
import { dot, esc, P } from "./figureDraw.ts";
import type { FigureColor, FigureSpec } from "./types.ts";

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
  const step = [1, 2, 5, 10].map((m) => m * p).find((v) => v >= raw)!;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-9; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : Number(v.toPrecision(12)));
  return out;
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

function pdf(d: { family: string; params: number[] }): (v: number) => number {
  const [a = 0, b = 1] = d.params;
  if (d.family === "normal") return (v) => Math.exp(-((v - a) ** 2) / (2 * b * b)) / (b * Math.sqrt(2 * Math.PI));
  if (d.family === "uniform") return (v) => (v >= a && v <= b ? 1 / (b - a) : 0);
  return (v) => (v >= 0 ? a * Math.exp(-a * v) : 0); // exponential（率 a）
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
      const p = plot(range(xs), range(ys));
      let body = `<defs>${marker(`${u}a`, P.yellow)}<clipPath id="${u}area"><rect x="${p.L}" y="${p.T}" width="${p.W - p.L - p.R}" height="${p.H - p.T - p.B}"/></clipPath></defs>` + p.axes;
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
      if (s.arrow) body += `<line x1="${p.sx(s.arrow.from[0])}" y1="${p.sy(s.arrow.from[1])}" x2="${p.sx(s.arrow.to[0])}" y2="${p.sy(s.arrow.to[1])}" stroke="${P.yellow}" stroke-width="1.8" marker-end="url(#${u}a)"/>` + (s.arrow.label ? t(p.sx(s.arrow.to[0]) + 4, p.sy(s.arrow.to[1]) + 12, s.arrow.label, P.yellow, 12) : "");
      return { w: p.W, h: p.H, body };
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

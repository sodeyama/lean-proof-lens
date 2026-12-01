/**
 * 図のモデル（表示に依存しない）。
 * TUI は文字のマス目として描き、Web 版は同じ領域 ID で SVG を描く。
 */
import type { VennRegion } from "./types.ts";

export interface VennCell {
  ch: string;
  /** そのマスが属する領域（枠や文字ラベルは null） */
  region: VennRegion | null;
  /** 輪郭（色が使えない端末でも領域の境目が分かるように） */
  edge: boolean;
}

export function vennRegionAt(x: number, y: number, w: number, h: number): VennRegion {
  const cy = h / 2;
  const rx = w * 0.27;
  const ry = h * 0.42;
  const inA = ((x - w * 0.38) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
  const inB = ((x - w * 0.62) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
  return inA && inB ? "ab" : inA ? "a" : inB ? "b" : "outside";
}

/** 各領域の中に点やラベルを置く位置 */
export function vennAnchor(region: VennRegion, w: number, h: number): { x: number; y: number } {
  const cy = Math.floor(h / 2);
  switch (region) {
    case "a": return { x: Math.round(w * 0.24), y: cy };
    case "b": return { x: Math.round(w * 0.76), y: cy };
    case "ab": return { x: Math.round(w * 0.5), y: cy };
    case "outside": return { x: Math.round(w * 0.06) + 1, y: h - 2 };
  }
}

export function vennGrid(
  w: number,
  h: number,
  labels: { a: string; b: string; universe: string },
  point?: VennRegion,
): VennCell[][] {
  const rows: VennCell[][] = [];
  for (let y = 0; y < h; y++) {
    const row: VennCell[] = [];
    for (let x = 0; x < w; x++) {
      const border = y === 0 || y === h - 1 || x === 0 || x === w - 1;
      if (border) {
        const ch = (y === 0 || y === h - 1) ? (x === 0 || x === w - 1 ? "+" : "-") : "|";
        row.push({ ch, region: null, edge: true });
        continue;
      }
      const r = vennRegionAt(x + 0.5, y + 0.5, w, h);
      const neighbors = [
        vennRegionAt(x + 1.5, y + 0.5, w, h),
        vennRegionAt(x - 0.5, y + 0.5, w, h),
        vennRegionAt(x + 0.5, y + 1.5, w, h),
        vennRegionAt(x + 0.5, y - 0.5, w, h),
      ];
      const edge = neighbors.some((n) => n !== r);
      row.push({ ch: edge ? "·" : " ", region: r, edge });
    }
    rows.push(row);
  }
  const put = (x: number, y: number, text: string) => {
    [...text].forEach((ch, i) => {
      const cell = rows[y]?.[x + i];
      if (cell) rows[y]![x + i] = { ...cell, ch, edge: false };
    });
  };
  put(2, 1, labels.universe);
  put(Math.round(w * 0.2), 2, labels.a);
  put(Math.round(w * 0.8), 2, labels.b);
  if (point) {
    const p = vennAnchor(point, w, h);
    put(p.x, p.y, "x");
  }
  return rows;
}

export interface Zone {
  id: string;
  lo: number;
  hi: number;
  count: number;
  ratio: number;
}

/** 半開区間 [edges[i], edges[i+1]) ごとの度数。範囲の外の値は outside に数える */
export function zoneCounts(edges: number[], samples: number[]): { zones: Zone[]; outside: number } {
  const zones: Zone[] = edges.slice(0, -1).map((lo, i) => ({ id: `zone${i}`, lo, hi: edges[i + 1]!, count: 0, ratio: 0 }));
  let outside = 0;
  for (const v of samples) {
    const z = zones.find((zz) => zz.lo <= v && v < zz.hi);
    if (z) z.count++;
    else outside++;
  }
  for (const z of zones) z.ratio = samples.length > 0 ? z.count / samples.length : 0;
  return { zones, outside };
}

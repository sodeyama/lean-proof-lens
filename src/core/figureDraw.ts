import { tr } from "./i18n.ts";
import type { Figure } from "./figures.ts";
/**
 * 図を描く小さな道具（色・文字・点・矢印・SVG の枠）。figures.ts と figureKinds.ts で共有する。
 */
export const P = {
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
export const FONT = `font-family="Hiragino Sans, STIX Two Math, Apple Symbols, sans-serif"`;

export function svg(w: number, h: number, body: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" ${FONT} font-size="13"><rect width="${w}" height="${h}" rx="8" fill="${P.bg}"/>${body}</svg>`;
}
export const text = (x: number, y: number, s: string, color = P.fg, extra = "") => `<text x="${x}" y="${y}" fill="${color}" ${extra}>${esc(s)}</text>`;
export const esc = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    // ᶜ（上付きの c）はフォントに無いことがあるので、小さい c を上にずらして描く
    .replace(/ᶜ/g, '<tspan dy="-6" font-size="70%">c</tspan><tspan dy="6"></tspan>');
/** 図の中の ID（マスク・切り抜き・矢印）を、図ごとに別にする（同じ画面に複数の図があっても混ざらない） */
export const uid = (key: string) => key.replace(/[^A-Za-z0-9]/g, (c) => `_${c.codePointAt(0)!.toString(16)}_`);
export const dot = (x: number, y: number, color = P.fg, r = 3.5) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${color}"/>`;
export const arrow = (x1: number, y1: number, x2: number, y2: number, color: string, id: string) =>
  `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="1.4" marker-end="url(#${id})"/>`;
export const arrowDef = (id: string, color = P.dim) =>
  `<defs><marker id="${id}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="${color}"/></marker></defs>`;
export const fig = (key: string, w: number, h: number, body: string, caption = tr("図は直観の例（証明ではない）", "The figure is an example for intuition, not a proof")): Figure => ({ key, svg: svg(w, h, body), w, h, caption });


/**
 * 数式の画像描画（terminal-math / tmath）を TUI の行に差し込む。
 *
 * 画像は Kitty グラフィックスの「仮想配置」で端末に送ってあり、画面上の位置は
 * Unicode プレースホルダ（U+10EEEE ＋ 行・列の結合文字）の文字で決まる。
 * 文字なので ink の再描画・折り返し・切り詰めにそのまま乗る。画像 ID は文字色（256 色の番号）で表す。
 *
 * 画像が使えない端末・tmath が無いとき・TeX の原表記を見ているときは、
 * 今までどおり Unicode の文字で出す（texToUnicode）。
 */
import { ROW_COLUMN_DIACRITICS } from "./kittyDiacritics.ts";
import type { Line, Seg } from "./lines.tsx";

import type { MathImage, MathImager, MathTexItem } from "../core/mathImage.ts";

export type { MathImage, MathImager, MathTexItem };

let imager: MathImager | undefined;

export function setMathImager(m: MathImager | undefined): void {
  imager = m;
}

export function mathImagesEnabled(): boolean {
  return imager !== undefined;
}

export function prepareMath(items: MathTexItem[]): void {
  imager?.prepare(items);
}

const PLACEHOLDER = String.fromCodePoint(0x10eeee);

/** 画像の 1 行ぶんのプレースホルダ文字列 */
export function placeholderRow(row: number, columns: number): string {
  const r = String.fromCodePoint(ROW_COLUMN_DIACRITICS[row]!);
  let s = "";
  for (let c = 0; c < columns; c++) s += PLACEHOLDER + r + String.fromCodePoint(ROW_COLUMN_DIACRITICS[c]!);
  return s;
}

function imageSeg(img: MathImage, row: number, base: Omit<Seg, "text">): Seg {
  return { ...base, text: placeholderRow(row, img.columns), color: `ansi256(${img.id})`, bold: false, dim: false, inverse: false, atomic: true };
}

function usable(img: MathImage | undefined, maxColumns: number, maxRows: number): img is MathImage {
  return !!img && img.columns <= maxColumns && img.rows <= maxRows && img.columns <= ROW_COLUMN_DIACRITICS.length && img.rows <= ROW_COLUMN_DIACRITICS.length;
}

/** 文中の数式を 1 行の画像の断片にする。使えなければ undefined */
export function inlineMathSeg(tex: string, base: Omit<Seg, "text">, maxColumns: number): Seg | undefined {
  if (!imager) return undefined;
  const img = imager.get(tex, false);
  return usable(img, maxColumns, 1) ? imageSeg(img, 0, base) : undefined;
}

/** 別行立ての数式を画像の行にする（先頭に prefix、1 行目の後ろに suffix）。使えなければ undefined */
export function displayMathLines(tex: string, width: number, prefix: Seg[] = [], suffix: Seg[] = []): Line[] | undefined {
  if (!imager) return undefined;
  const prefixWidth = prefix.reduce((a, s) => a + [...s.text].length, 0);
  const img = imager.get(tex, true);
  if (!usable(img, width - prefixWidth, 8)) return undefined;
  const pad: Seg[] = prefixWidth > 0 ? [{ text: " ".repeat(prefixWidth) }] : [];
  const lines: Line[] = [];
  for (let r = 0; r < img.rows; r++) {
    lines.push([...(r === 0 ? prefix : pad), imageSeg(img, r, {}), ...(r === 0 ? suffix : [])]);
  }
  return lines;
}

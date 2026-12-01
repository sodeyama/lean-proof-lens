/**
 * マウスの報告（xterm の SGR 形式：ESC [ < ボタン ; 列 ; 行 M|m）を読む。端末も Web も同じ形で使える。
 * ink は ESC を外した「[<0;12;5M」の形で渡してくる。列・行は 1 始まり。
 */
export interface MouseEvent {
  button: "left" | "middle" | "right" | "wheelUp" | "wheelDown" | "other";
  x: number;
  y: number;
  /** 押したとき true、離したとき false */
  press: boolean;
}

export function parseMouse(input: string): MouseEvent | null {
  const m = /^\x1b?\[<(\d+);(\d+);(\d+)([Mm])$/.exec(input);
  if (!m) return null;
  const b = Number(m[1]);
  const button = b === 64 ? "wheelUp" : b === 65 ? "wheelDown" : (b & 3) === 0 ? "left" : (b & 3) === 1 ? "middle" : (b & 3) === 2 ? "right" : "other";
  return { button, x: Number(m[2]), y: Number(m[3]), press: m[4] === "M" };
}

/** マウスの報告を始める・止める文字列（SGR 形式・押したときと離したとき） */
export const MOUSE_ON = "\x1b[?1000h\x1b[?1006h";
export const MOUSE_OFF = "\x1b[?1000l\x1b[?1006l";

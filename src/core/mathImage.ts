/**
 * 数式を画像で描く係の型（端末では tmath、Web では KaTeX などに差し替える）。
 * 実装は環境ごと（src/node/mathImages.ts）。ここは型だけ。
 */

export interface MathImage {
  /** 画像の ID（端末では Kitty の画像 ID 1〜255） */
  id: number;
  /** 占める桁数と行数 */
  columns: number;
  rows: number;
}

export interface MathTexItem {
  tex: string;
  /** true は別行立ての数式、false は文中の数式（1 行に収める） */
  display: boolean;
}

export interface MathImager {
  /** 表示用の名前 */
  readonly label: string;
  /** まとめて描いておく（同じものは二度描かない） */
  prepare(items: MathTexItem[]): void;
  /** 描けたものを返す。まだなら描く。描けなければ undefined */
  get(tex: string, display: boolean): MathImage | undefined;
  /** できあがった PNG（base64）を、columns 桁 × rows 行の画像として登録する（図など）。同じ key は二度送らない */
  png?(key: string, pngBase64: () => string | undefined, columns: number, rows: number): MathImage | undefined;
}

/** 教材の中の数式（定理・TeX 断片・文中の $…$）を集める */
export function collectLessonMath(content: {
  parts: { statement: { tex: string } }[];
  tex: { tex: string }[];
  steps: { text?: string; changed?: string; why?: string; syntax?: string }[];
}): MathTexItem[] {
  const items: MathTexItem[] = [];
  for (const p of content.parts) items.push({ tex: p.statement.tex, display: false });
  for (const t of content.tex) items.push({ tex: t.tex, display: true });
  const re = /\$([^$]+)\$/g;
  for (const s of content.steps) {
    for (const text of [s.text, s.changed, s.why, s.syntax]) {
      if (!text) continue;
      for (let m = re.exec(text); m; m = re.exec(text)) items.push({ tex: m[1]!, display: false });
    }
  }
  return items;
}

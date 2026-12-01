/**
 * 教材で使う定義（教材ページで、各教材の下に 📖 として並べる）。定義の中身はレンズで見せる（src/tui/lensPane.ts）。
 */
import { DEFINITIONS, type Definition } from "../core/definitions.ts";
import { lessonsUsingDefinition } from "../core/lens.ts";
import type { Lesson } from "../core/types.ts";

const defsCache = new WeakMap<Lesson, Definition[]>();

/** この教材で使う定義（Lean のコードかゴールに名前が出てくるもの）。教材ごとに覚えておく（教材ページを軽くする） */
export function definitionsForLesson(lesson: Lesson): Definition[] {
  let d = defsCache.get(lesson);
  if (!d) {
    d = DEFINITIONS.filter((x) => lessonsUsing(x, [lesson]).length > 0);
    defsCache.set(lesson, d);
  }
  return d;
}

/** この定義を使っている教材（Lean のコードかゴールに名前が出てくるもの） */
export const lessonsUsing = lessonsUsingDefinition;

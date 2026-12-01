import { loadLessons } from "../src/node/lessons.ts";
import type { Lesson } from "../src/core/types.ts";

let cache: Lesson[] | null = null;
export function lessons(): Lesson[] {
  if (!cache) {
    const r = loadLessons();
    if (r.errors.length) throw new Error(r.errors.join("\n"));
    cache = r.lessons;
  }
  return cache;
}
export function lesson(id: string): Lesson {
  const l = lessons().find((x) => x.content.id === id);
  if (!l) throw new Error(id);
  return l;
}

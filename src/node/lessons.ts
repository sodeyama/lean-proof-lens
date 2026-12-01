/** 教材の読み込み（Node 専用）。content/lessons/<id>/lesson.json と content/generated/<id>.proof.json を結合する */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { joinLesson } from "../core/lesson.ts";
import { parseProofData } from "../core/proofData.ts";
import type { Lesson, LessonContent } from "../core/types.ts";
import { sha256 } from "./lean.ts";
import { GENERATED_DIR, LEAN_DIR, LESSONS_DIR } from "./paths.ts";

export function readLessonContents(dir = LESSONS_DIR): LessonContent[] {
  return readdirSync(dir)
    .filter((d) => existsSync(join(dir, d, "lesson.json")))
    .map((d) => JSON.parse(readFileSync(join(dir, d, "lesson.json"), "utf8")) as LessonContent)
    .sort((a, b) => a.order - b.order);
}

export function loadLessons(): { lessons: Lesson[]; errors: string[] } {
  const lessons: Lesson[] = [];
  const errors: string[] = [];
  for (const content of readLessonContents()) {
    const proofPath = join(GENERATED_DIR, `${content.id}.proof.json`);
    if (!existsSync(proofPath)) {
      errors.push(`${content.id}: 証明データがありません（npm run lean:extract）`);
      continue;
    }
    try {
      const proof = parseProofData(JSON.parse(readFileSync(proofPath, "utf8")));
      const leanPath = join(LEAN_DIR, content.leanFile);
      const currentHash = existsSync(leanPath) ? sha256(readFileSync(leanPath, "utf8")) : null;
      const lesson = joinLesson(content, proof);
      if (currentHash !== proof.sourceHash) {
        lesson.warnings.push("抽出データが現在の .lean と一致しません（npm run lean:extract で作り直してください）");
      }
      lessons.push(lesson);
    } catch (e) {
      errors.push(`${content.id}: ${(e as Error).message}`);
    }
  }
  return { lessons, errors };
}

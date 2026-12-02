/**
 * 教材の読み込み（Node 専用）。content/lessons/<id>/lesson.json と content/generated/<id>.proof.json を結合する。
 * content/private/（.gitignore 済み）にある教材も、同じ形（private/lessons・private/generated）で読む。
 * 言語：LPL_LANG=en（plens --lang en）なら、lesson.en.json があればそちらを読む（無ければ日本語の lesson.json）。
 * 英語版は日本語版と同じ id・stepId・TeX 断片 ID・Lean の宣言を持つ（test/lessonLang.test.ts で検査）。
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { joinLesson } from "../core/lesson.ts";
import { parseProofData } from "../core/proofData.ts";
import type { Lesson, LessonContent } from "../core/types.ts";
import { sha256 } from "./lean.ts";
import { GENERATED_DIR, LEAN_DIR, LESSONS_DIR, PRIVATE_GENERATED_DIR, PRIVATE_LESSONS_DIR } from "./paths.ts";

export type LessonLang = "ja" | "en";

/** 教材の言語（LPL_LANG。既定は日本語） */
export function lessonLang(env: NodeJS.ProcessEnv = process.env): LessonLang {
  return env.LPL_LANG === "en" ? "en" : "ja";
}

export function readLessonContents(dir = LESSONS_DIR, lang: LessonLang = lessonLang()): LessonContent[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((d) => existsSync(join(dir, d, "lesson.json")))
    .map((d) => {
      const en = join(dir, d, "lesson.en.json");
      const file = lang === "en" && existsSync(en) ? en : join(dir, d, "lesson.json");
      return JSON.parse(readFileSync(file, "utf8")) as LessonContent;
    })
    .sort((a, b) => a.order - b.order);
}

/** 教材と、その証明データの置き場所（公開の教材と、git に入れない教材） */
export function lessonSources(): { content: LessonContent; generatedDir: string }[] {
  return [
    ...readLessonContents(LESSONS_DIR).map((content) => ({ content, generatedDir: GENERATED_DIR })),
    // LPL_PRIVATE=0 なら git に入れない教材を読まない（公開する画面の録画などで、非公開の教材の題名を出さない）
    ...(process.env.LPL_PRIVATE === "0" ? [] : readLessonContents(PRIVATE_LESSONS_DIR).map((content) => ({ content, generatedDir: PRIVATE_GENERATED_DIR }))),
  ].sort((a, b) => a.content.order - b.content.order);
}

export function loadLessons(): { lessons: Lesson[]; errors: string[] } {
  const lessons: Lesson[] = [];
  const errors: string[] = [];
  for (const { content, generatedDir } of lessonSources()) {
    const proofPath = join(generatedDir, `${content.id}.proof.json`);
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

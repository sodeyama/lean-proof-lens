import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** リポジトリのルート（src/node から 2 つ上） */
export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
export const LEAN_DIR = join(ROOT, "lean");
export const CONTENT_DIR = join(ROOT, "content");
export const LESSONS_DIR = join(CONTENT_DIR, "lessons");
export const GENERATED_DIR = join(CONTENT_DIR, "generated");
/** git に入れない教材（.gitignore 済み）。著作権に配慮が要る教材や、個人の教材を置く */
export const PRIVATE_DIR = join(CONTENT_DIR, "private");
export const PRIVATE_LESSONS_DIR = join(PRIVATE_DIR, "lessons");
export const PRIVATE_GENERATED_DIR = join(PRIVATE_DIR, "generated");
export const PRIVATE_COURSES_DIR = join(PRIVATE_DIR, "courses");

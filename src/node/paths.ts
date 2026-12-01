import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** リポジトリのルート（src/node から 2 つ上） */
export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
export const LEAN_DIR = join(ROOT, "lean");
export const CONTENT_DIR = join(ROOT, "content");
export const LESSONS_DIR = join(CONTENT_DIR, "lessons");
export const GENERATED_DIR = join(CONTENT_DIR, "generated");

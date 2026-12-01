/**
 * 学習の記録（手元のファイル。公開リポジトリには入れない）。
 * 置き場所：$LPL_DATA_DIR か ~/.local/share/lean-proof-lens/progress.json
 * 残すのは、読んだ手・確認の質問に答えた数・最後に開いた手・日時だけ（会話の中身は残さない）。
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

export interface LessonProgress {
  visited: string[];
  checks: number;
  lastStepId: string | null;
  updatedAt: string;
}

export type ProgressMap = Record<string, LessonProgress>;

export function progressFile(): string {
  return join(process.env.LPL_DATA_DIR ?? join(homedir(), ".local/share/lean-proof-lens"), "progress.json");
}

export function createProgressStore(file = progressFile()) {
  let data: ProgressMap = {};
  try {
    if (existsSync(file)) data = JSON.parse(readFileSync(file, "utf8")) as ProgressMap;
  } catch {
    data = {};
  }
  const save = () => {
    try {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(`${file}.tmp`, JSON.stringify(data, null, 1));
      renameSync(`${file}.tmp`, file);
    } catch {
      // 記録できなくても学習は続ける
    }
  };
  const entry = (id: string): LessonProgress => (data[id] ??= { visited: [], checks: 0, lastStepId: null, updatedAt: new Date().toISOString() });
  return {
    all: (): ProgressMap => data,
    visit(lessonId: string, stepId: string) {
      const e = entry(lessonId);
      if (!e.visited.includes(stepId)) e.visited.push(stepId);
      e.lastStepId = stepId;
      e.updatedAt = new Date().toISOString();
      save();
    },
    answeredCheck(lessonId: string) {
      entry(lessonId).checks++;
      save();
    },
  };
}

export type ProgressStore = ReturnType<typeof createProgressStore>;

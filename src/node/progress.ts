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

/** まとめた教材：新しい id ← 古い id。古い記録は新しい教材へ引き継ぐ（手の id は同じまま） */
export const MERGED_LESSONS: Record<string, string[]> = { "linear-map": ["linear-zero", "linear-ker-add"] };

/** 古い教材の記録を、まとめた先の教材へ引き継ぐ（まとめた先にまだ記録が無いときだけ） */
export function migrateProgress(data: ProgressMap): ProgressMap {
  for (const [to, from] of Object.entries(MERGED_LESSONS)) {
    const olds = from.map((id) => data[id]).filter((e): e is LessonProgress => !!e);
    if (data[to] || olds.length === 0) continue;
    const latest = [...olds].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]!;
    data[to] = { visited: [...new Set(olds.flatMap((e) => e.visited))], checks: olds.reduce((n, e) => n + e.checks, 0), lastStepId: latest.lastStepId, updatedAt: latest.updatedAt };
  }
  return data;
}

export function createProgressStore(file = progressFile()) {
  let data: ProgressMap = {};
  try {
    if (existsSync(file)) data = migrateProgress(JSON.parse(readFileSync(file, "utf8")) as ProgressMap);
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

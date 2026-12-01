/**
 * チャットから教材を作る（Node 専用）。
 *   AI に案を作らせる → 危ない命令を弾く → 常駐の Lean で検証 → 受理されなければエラーを渡して作り直す（最大 3 回）
 *   → 受理されたら教材にして、手元のフォルダに保存する（公開リポジトリには入れない）。
 * 保存先：$LPL_DATA_DIR か ~/.local/share/lean-proof-lens/generated/<id>/{lesson.json, proof.json}
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { checkGeneratedLean } from "../core/generated.ts";
import { buildLessonGenPrompt, extractLessonRules, generatedLesson, LESSON_GEN_SCHEMA, lessonFromGen, lessonGenSystem, parseLessonGen, type LessonGen } from "../core/lessonGen.ts";
import { validateLesson } from "../core/lesson.ts";
import { buildProofData, parseProofData, type RawExtraction } from "../core/proofData.ts";
import type { TutorProvider } from "../core/tutor.ts";
import type { Lesson, LessonContent } from "../core/types.ts";
import { mathlibRev, sha256 } from "./lean.ts";
import { useWholeMathlib } from "./leanServer.ts";
import { ROOT } from "./paths.ts";

/** 教材づくりの決まり：Claude Code と同じ SKILL.md の「教材の決まり」の節（定理の教材か式のページか、式のページの書き方） */
export const LESSON_SKILL = join(ROOT, ".claude/skills/lesson-authoring/SKILL.md");

export function lessonRules(file = LESSON_SKILL): string {
  try {
    return extractLessonRules(readFileSync(file, "utf8"));
  } catch {
    return "";
  }
}

export function generatedDir(): string {
  return join(process.env.LPL_DATA_DIR ?? join(homedir(), ".local/share/lean-proof-lens"), "generated");
}

export type MakeProgress = { stage: "drafting" | "checking" | "repairing" | "saving"; attempt: number; detail?: string };

export type MakeResult =
  | { ok: true; lesson: Lesson; attempts: number }
  | { ok: false; reason: string; attempts: number };

export async function makeLesson(
  topic: string,
  deps: {
    provider: TutorProvider;
    extract: (code: string) => Promise<RawExtraction>;
    currentLesson?: string;
    onProgress?: (p: MakeProgress) => void;
    maxAttempts?: number;
    now?: () => Date;
    save?: boolean;
    /** カリキュラムの予定の節から作るとき */
    planId?: string;
    course?: string;
    /** 教材の決まり（省略すると SKILL.md から読む） */
    rules?: string;
  },
): Promise<MakeResult> {
  const system = lessonGenSystem(deps.rules ?? lessonRules());
  if (!deps.provider.generate) return { ok: false, reason: `${deps.provider.label} では教材を作れません（AI のチューター claude か codex を選んでください：/tutor claude）`, attempts: 0 };
  const max = deps.maxAttempts ?? 3;
  let previous: { lean: string; errors: string[] } | undefined;
  for (let attempt = 1; attempt <= max; attempt++) {
    deps.onProgress?.({ stage: attempt === 1 ? "drafting" : "repairing", attempt });
    let gen: LessonGen;
    try {
      gen = parseLessonGen(await deps.provider.generate(system, buildLessonGenPrompt(topic, { currentLesson: deps.currentLesson, previous }), LESSON_GEN_SCHEMA));
    } catch (e) {
      return { ok: false, reason: `教材の案を作れませんでした: ${(e as Error).message.slice(0, 300)}`, attempts: attempt };
    }
    const check = checkGeneratedLean(gen.lean);
    if (!check.ok) {
      previous = { lean: gen.lean, errors: [check.reason] };
      continue;
    }
    const code = useWholeMathlib(check.code);
    deps.onProgress?.({ stage: "checking", attempt });
    let raw: RawExtraction;
    try {
      raw = await deps.extract(code);
    } catch (e) {
      return { ok: false, reason: `Lean で検査できませんでした: ${(e as Error).message.slice(0, 300)}`, attempts: attempt };
    }
    // 印（-- @step）どおりに手を分ける。最後の回だけ、印の漏れは自動で補う
    const proof = buildProofData(raw, {
      lessonFile: "(チャットから作った教材)",
      source: code,
      sourceHash: sha256(code),
      mathlibRev: mathlibRev(),
      allowAutoSteps: attempt === max,
    });
    const errors = [...raw.messages.filter((m) => m.severity === "error").map((m) => `${m.pos.line} 行目: ${m.text.split("\n")[0]}`), ...proof.report.problems];
    if (proof.report.verified && proof.steps.length > 0) {
      deps.onProgress?.({ stage: "saving", attempt });
      const createdAt = (deps.now?.() ?? new Date()).toISOString();
      const id = `gen-${createdAt.replace(/[^0-9]/g, "").slice(0, 14)}`;
      const content = lessonFromGen(id, gen, proof, { topic, createdAt, planId: deps.planId, course: deps.course });
      // 式のページの印と中身が合わなければ（証明の印なのに定理が無い、など）、理由を渡して作り直させる
      const bad = validateLesson(content, proof);
      if (bad.length > 0) {
        previous = { lean: code, errors: bad.slice(0, 8) };
        continue;
      }
      const lesson = generatedLesson(content, proof);
      if (deps.save !== false) saveGenerated(content, proof);
      return { ok: true, lesson, attempts: attempt };
    }
    previous = { lean: code, errors: errors.length ? errors.slice(0, 8) : ["一手も取り出せませんでした"] };
  }
  return { ok: false, reason: `Lean が ${max} 回とも受理しませんでした。最後のエラー: ${previous?.errors.slice(0, 2).join(" / ") ?? "不明"}`, attempts: max };
}

function saveGenerated(content: LessonContent, proof: import("../core/types.ts").ProofData): void {
  const dir = join(generatedDir(), content.id);
  mkdirSync(dir, { recursive: true });
  for (const [name, data] of [["lesson.json", content], ["proof.json", proof]] as const) {
    writeFileSync(join(dir, `${name}.tmp`), JSON.stringify(data, null, 1));
    renameSync(join(dir, `${name}.tmp`), join(dir, name));
  }
}

/** 保存しておいた「チャットから作った教材」を読み込む（壊れたものは飛ばす） */
export function loadGeneratedLessons(dir = generatedDir()): { lessons: Lesson[]; errors: string[] } {
  const lessons: Lesson[] = [];
  const errors: string[] = [];
  if (!existsSync(dir)) return { lessons, errors };
  for (const id of readdirSync(dir).sort()) {
    try {
      const content = JSON.parse(readFileSync(join(dir, id, "lesson.json"), "utf8")) as LessonContent;
      const proof = parseProofData(JSON.parse(readFileSync(join(dir, id, "proof.json"), "utf8")));
      lessons.push(generatedLesson(content, proof));
    } catch (e) {
      errors.push(`チャットから作った教材 ${id} を読めませんでした: ${(e as Error).message.slice(0, 120)}`);
    }
  }
  return { lessons, errors };
}

/** content/courses/*.json のカリキュラムを読む */
export function loadCurricula(dir: string): import("../core/curriculum.ts").Curriculum[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => JSON.parse(readFileSync(join(dir, f), "utf8")));
}

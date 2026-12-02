/**
 * claude / codex の CLI をチューターとして呼ぶ（Node 専用）。
 * Web 版では、この層をサーバー側に置き、ブラウザには API キーも CLI も渡さない。
 */
import { tr } from "../core/i18n.ts";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  buildTutorPrompt,
  parseTutorReply,
  REPLY_SCHEMA,
  TUTOR_SYSTEM_PROMPT,
  type TutorProvider,
  type TutorRequest,
} from "../core/tutor.ts";
import type { Lesson } from "../core/types.ts";
import { run } from "./lean.ts";

export function commandExists(cmd: string): boolean {
  return spawnSync("which", [cmd], { stdio: "ignore" }).status === 0;
}

/** 練習中なら、学習者のコード（行番号を外したもの）を返答の検査に渡す */
function practiceCtx(req: TutorRequest): { practiceLines: number | null; practiceSource?: string } {
  if (!req.attempt) return { practiceLines: null };
  const src = req.attempt.code.split("\n").map((l) => l.replace(/^\s*\d+\| /, "")).join("\n");
  return { practiceLines: src.split("\n").length, practiceSource: src };
}

const TIMEOUT_MS = Number(process.env.LPL_TUTOR_TIMEOUT_MS ?? 180_000);

function scratchDir(): string {
  return mkdtempSync(join(tmpdir(), "lpl-tutor-"));
}

export function createClaudeProvider(getLesson: (id: string) => Lesson | undefined): TutorProvider {
  const bin = process.env.LPL_CLAUDE_BIN ?? "claude";
  const model = process.env.LPL_CLAUDE_MODEL;
  /** claude -p にスキーマ付きで聞き、構造化した答えを返す（ツールなし・空の一時フォルダ・会話を残さない） */
  async function structured(system: string, prompt: string, schema: object, signal?: AbortSignal, timeoutMs = TIMEOUT_MS): Promise<unknown> {
    const dir = scratchDir();
    try {
      const args = [
        "-p",
        "--output-format", "json",
        "--json-schema", JSON.stringify(schema),
        "--system-prompt", system,
        "--tools", "",
        "--no-session-persistence",
        "--strict-mcp-config",
        "--disable-slash-commands",
        ...(model ? ["--model", model] : []),
      ];
      const r = await run(bin, args, { cwd: dir, input: prompt, timeoutMs, signal });
      if (r.timedOut) throw new Error("Claude の応答が時間切れになりました");
      let out: { is_error?: boolean; structured_output?: unknown; result?: string; subtype?: string };
      try {
        out = JSON.parse(r.stdout);
      } catch {
        throw new Error(`Claude の出力を読めませんでした（code ${r.code}）: ${(r.stderr || r.stdout).slice(-400)}`);
      }
      if (out.is_error) throw new Error(`Claude がエラーを返しました: ${out.result ?? out.subtype ?? "不明"}`);
      return out.structured_output ?? (out.result ? JSON.parse(out.result) : null);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  return {
    generate: (system, prompt, schema, signal) => structured(system, prompt, schema, signal, Math.max(TIMEOUT_MS, 300_000)),
    id: "claude",
    label: tr(`Claude（claude -p${model ? ` --model ${model}` : ""}）`, `Claude (claude -p${model ? ` --model ${model}` : ""})`),
    external: true,
    destination: tr("質問・選択中の一手の Lean コードと前後の状態・教材の説明を Anthropic に送る", "Sends your question, the selected step's Lean code and states, and the lesson text to Anthropic"),
    isAI: true,
    async ask(req: TutorRequest, signal?: AbortSignal) {
      const lesson = getLesson(req.lessonId);
      if (!lesson) throw new Error(`教材がありません: ${req.lessonId}`);
      const out = await structured(TUTOR_SYSTEM_PROMPT, buildTutorPrompt(req), REPLY_SCHEMA, signal);
      return parseTutorReply(out, lesson, practiceCtx(req));
    },
  };
}

export function createCodexProvider(getLesson: (id: string) => Lesson | undefined): TutorProvider {
  const bin = process.env.LPL_CODEX_BIN ?? "codex";
  const model = process.env.LPL_CODEX_MODEL;
  /** codex exec にスキーマ付きで聞く（読み取り専用・空の一時フォルダ・会話を残さない） */
  async function structured(system: string, prompt: string, schema: object, signal?: AbortSignal, timeoutMs = TIMEOUT_MS): Promise<unknown> {
    const dir = scratchDir();
    try {
      const schemaPath = join(dir, "schema.json");
      const outPath = join(dir, "reply.json");
      writeFileSync(schemaPath, JSON.stringify(schema));
      const args = [
        "exec",
        "--skip-git-repo-check",
        "--sandbox", "read-only",
        "--ephemeral",
        "--color", "never",
        "--output-schema", schemaPath,
        "-o", outPath,
        ...(model ? ["-m", model] : []),
        "-",
      ];
      const input = `${system}\n\nファイルの読み書きやコマンドの実行はせず、次の内容だけから答えてください。\n\n${prompt}`;
      const r = await run(bin, args, { cwd: dir, input, timeoutMs, signal });
      if (r.timedOut) throw new Error("Codex の応答が時間切れになりました");
      let text: string;
      try {
        text = readFileSync(outPath, "utf8");
      } catch {
        throw new Error(`Codex が返答を出しませんでした（code ${r.code}）: ${r.stderr.slice(-400)}`);
      }
      return JSON.parse(text);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  return {
    generate: (system, prompt, schema, signal) => structured(system, prompt, schema, signal, Math.max(TIMEOUT_MS, 300_000)),
    id: "codex",
    label: tr(`Codex（codex exec${model ? ` -m ${model}` : ""}）`, `Codex (codex exec${model ? ` -m ${model}` : ""})`),
    external: true,
    destination: tr("質問・選択中の一手の Lean コードと前後の状態・教材の説明を OpenAI に送る", "Sends your question, the selected step's Lean code and states, and the lesson text to OpenAI"),
    isAI: true,
    async ask(req: TutorRequest, signal?: AbortSignal) {
      const lesson = getLesson(req.lessonId);
      if (!lesson) throw new Error(`教材がありません: ${req.lessonId}`);
      const out = await structured(TUTOR_SYSTEM_PROMPT, buildTutorPrompt(req), REPLY_SCHEMA, signal);
      return parseTutorReply(out, lesson, practiceCtx(req));
    },
  };
}

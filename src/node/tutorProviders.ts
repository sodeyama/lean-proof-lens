/**
 * claude / codex の CLI をチューターとして呼ぶ（Node 専用）。
 * Web 版では、この層をサーバー側に置き、ブラウザには API キーも CLI も渡さない。
 */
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
  return {
    id: "claude",
    label: `Claude（claude -p${model ? ` --model ${model}` : ""}）`,
    external: true,
    destination: "質問・選択中の一手の Lean コードと前後の状態・教材の説明を Anthropic に送る",
    isAI: true,
    async ask(req: TutorRequest, signal?: AbortSignal) {
      const lesson = getLesson(req.lessonId);
      if (!lesson) throw new Error(`教材がありません: ${req.lessonId}`);
      const dir = scratchDir();
      try {
        const args = [
          "-p",
          "--output-format", "json",
          "--json-schema", JSON.stringify(REPLY_SCHEMA),
          "--system-prompt", TUTOR_SYSTEM_PROMPT,
          "--tools", "",
          "--no-session-persistence",
          "--strict-mcp-config",
          "--disable-slash-commands",
          ...(model ? ["--model", model] : []),
        ];
        // 作業フォルダを空の一時フォルダにして、このリポジトリの CLAUDE.md などを読ませない
        const r = await run(bin, args, { cwd: dir, input: buildTutorPrompt(req), timeoutMs: TIMEOUT_MS, signal });
        if (r.timedOut) throw new Error("Claude の応答が時間切れになりました");
        let out: { is_error?: boolean; structured_output?: unknown; result?: string; subtype?: string };
        try {
          out = JSON.parse(r.stdout);
        } catch {
          throw new Error(`Claude の出力を読めませんでした（code ${r.code}）: ${(r.stderr || r.stdout).slice(-400)}`);
        }
        if (out.is_error) throw new Error(`Claude がエラーを返しました: ${out.result ?? out.subtype ?? "不明"}`);
        const structured = out.structured_output ?? (out.result ? JSON.parse(out.result) : null);
        return parseTutorReply(structured, lesson, practiceCtx(req));
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
  };
}

export function createCodexProvider(getLesson: (id: string) => Lesson | undefined): TutorProvider {
  const bin = process.env.LPL_CODEX_BIN ?? "codex";
  const model = process.env.LPL_CODEX_MODEL;
  return {
    id: "codex",
    label: `Codex（codex exec${model ? ` -m ${model}` : ""}）`,
    external: true,
    destination: "質問・選択中の一手の Lean コードと前後の状態・教材の説明を OpenAI に送る",
    isAI: true,
    async ask(req: TutorRequest, signal?: AbortSignal) {
      const lesson = getLesson(req.lessonId);
      if (!lesson) throw new Error(`教材がありません: ${req.lessonId}`);
      const dir = scratchDir();
      try {
        const schemaPath = join(dir, "schema.json");
        const outPath = join(dir, "reply.json");
        writeFileSync(schemaPath, JSON.stringify(REPLY_SCHEMA));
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
        const prompt = `${TUTOR_SYSTEM_PROMPT}\n\nファイルの読み書きやコマンドの実行はせず、次の内容だけから答えてください。\n\n${buildTutorPrompt(req)}`;
        const r = await run(bin, args, { cwd: dir, input: prompt, timeoutMs: TIMEOUT_MS, signal });
        if (r.timedOut) throw new Error("Codex の応答が時間切れになりました");
        let text: string;
        try {
          text = readFileSync(outPath, "utf8");
        } catch {
          throw new Error(`Codex が返答を出しませんでした（code ${r.code}）: ${r.stderr.slice(-400)}`);
        }
        return parseTutorReply(JSON.parse(text), lesson, practiceCtx(req));
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
  };
}

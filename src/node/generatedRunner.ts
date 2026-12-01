/**
 * チューターが提案した Lean の例を、手元の Lean で実際に処理して検証する（Node 専用）。
 * 一時フォルダに書き、終わったら消す（会話の中身を保存しない）。
 * Web 版では、これを別の検証サービス（ネットワークなしのコンテナ等）に分ける。
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkGeneratedLean, makeGeneratedLesson } from "../core/generated.ts";
import { buildProofData, type RawExtraction } from "../core/proofData.ts";
import type { GeneratedLean } from "../core/tutor.ts";
import type { Lesson } from "../core/types.ts";
import { extract, mathlibRev, sha256 } from "./lean.ts";
import { useWholeMathlib } from "./leanServer.ts";

let counter = 0;

export type VerifyResult =
  | { kind: "rejected"; reason: string }
  | { kind: "failed"; problems: string[]; lesson: Lesson | null }
  | { kind: "verified"; lesson: Lesson };

/**
 * extractCode を渡すと、それ（常駐の Lean）で検査する。そのとき Mathlib の個別の import は「import Mathlib」にまとめる。
 * 渡さなければ、一時ファイルに書いて lake exe extract で検査する（Mathlib の読み込みから毎回やるので遅い）。
 */
export async function verifyGeneratedLean(
  gen: GeneratedLean,
  meta: { title: string; question: string },
  signal?: AbortSignal,
  extractCode?: (code: string) => Promise<RawExtraction>,
): Promise<VerifyResult> {
  const check0 = checkGeneratedLean(gen.code);
  if (!check0.ok) return { kind: "rejected", reason: check0.reason };
  const check = extractCode ? { ...check0, code: useWholeMathlib(check0.code) } : check0;
  const dir = mkdtempSync(join(tmpdir(), "lpl-gen-"));
  const file = join(dir, "Generated.lean");
  try {
    let raw: RawExtraction;
    if (extractCode) raw = await extractCode(check.code);
    else {
      writeFileSync(file, check.code);
      raw = await extract(file, { signal });
    }
    const proof = buildProofData(raw, {
      lessonFile: "(チューターの例)",
      source: check.code,
      sourceHash: sha256(check.code),
      mathlibRev: mathlibRev(),
      allowAutoSteps: true,
    });
    const id = `generated-${++counter}`;
    if (proof.steps.length === 0) return { kind: "failed", problems: proof.report.problems.length ? proof.report.problems : ["一手も取り出せませんでした"], lesson: null };
    const lesson = makeGeneratedLesson(id, proof, gen, meta);
    return proof.report.verified ? { kind: "verified", lesson } : { kind: "failed", problems: proof.report.problems, lesson };
  } catch (e) {
    return { kind: "failed", problems: [(e as Error).message], lesson: null };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

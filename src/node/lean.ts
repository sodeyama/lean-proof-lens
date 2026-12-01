/**
 * Lean の実行（Node 専用）。抽出器 lean/Extract.lean を lake exe で動かす。
 * 将来の Web 版では、この層をサーバー側（検証サービス）に置き、ブラウザからは呼ばない。
 */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseRawExtraction, type RawExtraction } from "../core/proofData.ts";
import { LEAN_DIR } from "./paths.ts";

export function sha256(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

export function mathlibRev(leanDir = LEAN_DIR): string | null {
  const manifest = join(leanDir, "lake-manifest.json");
  if (!existsSync(manifest)) return null;
  const m = JSON.parse(readFileSync(manifest, "utf8")) as { packages?: { name: string; rev: string; inputRev?: string }[] };
  const p = m.packages?.find((x) => x.name === "mathlib");
  return p ? `${p.inputRev ?? "?"} (${p.rev})` : null;
}

export interface RunResult {
  code: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
}

export function run(cmd: string, args: string[], opts: { cwd?: string; timeoutMs?: number; input?: string; signal?: AbortSignal; env?: NodeJS.ProcessEnv } = {}): Promise<RunResult> {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(cmd, args, { cwd: opts.cwd, env: opts.env ?? process.env, stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    const timer = opts.timeoutMs
      ? setTimeout(() => { timedOut = true; child.kill("SIGKILL"); }, opts.timeoutMs)
      : null;
    const onAbort = () => child.kill("SIGKILL");
    opts.signal?.addEventListener("abort", onAbort);
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    child.on("error", (e) => { if (timer) clearTimeout(timer); reject(e); });
    child.on("close", (code) => {
      if (timer) clearTimeout(timer);
      opts.signal?.removeEventListener("abort", onAbort);
      resolvePromise({ code, stdout, stderr, timedOut });
    });
    child.stdin.end(opts.input ?? "");
  });
}

/** `lake exe extract <file>` を実行して raw 形式を返す。file は LEAN_DIR からの相対でも絶対でもよい */
export async function extract(file: string, opts: { timeoutMs?: number; signal?: AbortSignal } = {}): Promise<RawExtraction> {
  const r = await run("lake", ["exe", "extract", file], { cwd: LEAN_DIR, timeoutMs: opts.timeoutMs ?? 180_000, signal: opts.signal });
  if (r.timedOut) throw new Error("Lean の実行が時間切れになりました");
  const line = r.stdout.split("\n").find((l) => l.startsWith("{"));
  if (r.code !== 0 || !line) {
    throw new Error(`抽出器が失敗しました（code ${r.code}）: ${r.stderr.slice(-2000)}`);
  }
  return parseRawExtraction(JSON.parse(line));
}

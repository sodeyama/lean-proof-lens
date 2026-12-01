/**
 * 秘密（API キー）を 1Password から読む（Node 専用）。
 *
 * なぜ `op run` で包まないか：op run は秘密を伏せるために子の出力をパイプで受けるので、
 * TUI から端末が見えなくなり（幅が 80 桁になる・画像が出ない）、画面が崩れる。
 * そこで起動時に `op read` で参照（op://…）を読み、値はこのプロセスのメモリにだけ置く。
 *
 * - 値は環境変数に入れない（チューターの claude / codex・lake などの子プロセスに渡さない）。
 *   すでに環境変数にある場合も、読み取ったら環境変数から消す。
 * - 値はファイル・引数・ログに書かない。op read の参照（op://…）は .env.op（.gitignore 済み）にだけ書く。
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

const secrets = new Map<string, string>();

export function getSecret(name: string): string | undefined {
  return secrets.get(name);
}

/** 環境変数にある秘密をメモリへ移し、環境変数からは消す（子プロセスに渡さない） */
export function takeFromEnv(names: string[]): void {
  for (const n of names) {
    const v = process.env[n];
    if (v && !v.startsWith("op://")) secrets.set(n, v.trim());
    delete process.env[n];
  }
}

/**
 * .env.op（KEY=op://Vault/項目/フィールド の行）を読み、op read で値を取ってメモリに置く。
 * 返すのは画面に出す短い説明（値は含まない）。
 */
export function loadOpRefs(file: string, wanted: string[]): string[] {
  const notes: string[] = [];
  if (!existsSync(file)) return notes;
  for (const line of readFileSync(file, "utf8").split("\n")) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(op:\/\/\S+)\s*$/.exec(line);
    if (!m || !wanted.includes(m[1]!) || secrets.has(m[1]!)) continue;
    const r = spawnSync("op", ["read", "--no-newline", m[2]!], { encoding: "utf8", timeout: 60_000 });
    if (r.status === 0 && r.stdout) secrets.set(m[1]!, r.stdout.trim());
    else notes.push(`${m[1]} を 1Password から読めませんでした（1Password を解錠してから起動し直してください）。`);
  }
  return notes;
}

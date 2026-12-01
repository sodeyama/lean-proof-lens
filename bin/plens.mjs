#!/usr/bin/env node
/**
 * plens：lean-proof-lens の起動コマンド（npm link か npm install -g で入る）。
 *   plens                 教材ページから
 *   plens <教材 ID|番号>   その教材の学習画面から
 *   plens --gemini        読み上げを Gemini TTS に（鍵はリポジトリ直下の .env.op の op:// 参照から op read で読む）
 *   plens --secrets <file> 鍵の参照ファイルを指定する
 *   plens --lang en        英語版の教材を読む（英語版の無い教材は日本語）
 *   plens --help
 * TypeScript のまま tsx で読み込む（同じプロセスで動かすので、端末はそのまま TUI に渡る）。
 */
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);

if (args.includes("--help") || args.includes("-h")) {
  process.stdout.write(`plens — Lean 4 の証明を一手ずつ、紙の証明と対応させて読む

使い方
  plens                  教材ページから始める
  plens <教材 ID|番号>    その教材の学習画面から（例: plens de-morgan）
  plens --gemini         読み上げを Gemini の声に（${join(root, ".env.op")} の op:// 参照を 1Password から読む）
  plens --secrets <file> 鍵の参照ファイルを指定する
  plens --lang en        英語版の教材を読む（Read the English lessons. Lessons without one stay Japanese）
  plens --help           この案内

起動後は ? で操作の一覧。環境変数（LPL_TUTOR など）は README を参照。
`);
  process.exit(0);
}

// --gemini は --secrets <リポジトリ>/.env.op の略
const gemini = args.indexOf("--gemini");
if (gemini >= 0) args.splice(gemini, 1, "--secrets", join(root, ".env.op"));
process.argv = [process.argv[0], join(root, "src/tui/main.tsx"), ...args];

const { register } = await import("tsx/esm/api");
// tsconfig（jsx の設定）は、どこから起動してもリポジトリのものを使う
register({ tsconfig: join(root, "tsconfig.json") });
await import(join(root, "src/tui/main.tsx"));

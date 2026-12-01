/**
 * 会話を手元のファイルに残す（Node 専用。公開リポジトリには入れない）。
 * 置き場所：$LPL_DATA_DIR か ~/.local/share/lean-proof-lens/chats/<起動した日時>/
 *   chat.jsonl        発言を 1 行 1 件（質問・チューターの返答・案内）
 *   examples/<n>.lean チューターが返答に付けた Lean の例
 * チャットから作った教材は generated/ に保存済み（lessonMaker.ts）。
 */
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export function chatsDir(): string {
  return join(process.env.LPL_DATA_DIR ?? join(homedir(), ".local/share/lean-proof-lens"), "chats");
}

export function createChatLog(now = new Date()) {
  const dir = join(chatsDir(), now.toISOString().replace(/[:.]/g, "-").slice(0, 19));
  let examples = 0;
  let ready = false;
  return {
    dir,
    write(entry: { role: string; text: string; lessonId: string | null; stepId: string | null; source?: string; reply?: unknown }) {
      try {
        if (!ready) {
          mkdirSync(join(dir, "examples"), { recursive: true });
          ready = true;
        }
        appendFileSync(join(dir, "chat.jsonl"), `${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`);
        const lean = (entry.reply as { lean?: { code?: string; purpose?: string } } | undefined)?.lean;
        if (lean?.code) writeFileSync(join(dir, "examples", `${++examples}.lean`), `-- ${lean.purpose ?? ""}\n${lean.code}\n`);
      } catch {
        // 記録できなくても学習は続ける
      }
    },
  };
}

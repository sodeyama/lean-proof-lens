/**
 * チャットから教材を作る流れを、本物の AI と常駐の Lean で通しで試す。
 *   npx tsx scripts/make-lesson.ts claude "偶数どうしの和は偶数、の教材を作って"
 * 保存先は LPL_DATA_DIR（未指定なら ~/.local/share/lean-proof-lens）。
 */
import { createClaudeProvider, createCodexProvider } from "../src/node/tutorProviders.ts";
import { LeanServer } from "../src/node/leanServer.ts";
import { makeLesson } from "../src/node/lessonMaker.ts";

const [which = "claude", topic = "偶数どうしの和は偶数、の教材を作って"] = process.argv.slice(2);
const provider = which === "codex" ? createCodexProvider(() => undefined) : createClaudeProvider(() => undefined);
const server = new LeanServer();
const t0 = Date.now();
const sec = () => `${((Date.now() - t0) / 1000).toFixed(0)}s`;
server.onStatus((s) => console.log(`[${sec()}] Lean: ${s.state}`));
void server.start();
const res = await makeLesson(topic, {
  provider,
  extract: (code) => server.check(code, "Generated.lean"),
  onProgress: (p) => console.log(`[${sec()}] ${p.stage}（${p.attempt} 回目）`),
});
if (res.ok) {
  const l = res.lesson;
  console.log(`[${sec()}] 受理（${res.attempts} 回目）: ${l.content.title}`);
  console.log(`  定理: ${l.content.parts[0]?.statement.ja}  TeX: ${l.content.parts[0]?.statement.tex}`);
  for (const s of l.steps) console.log(`  ${s.index + 1}. ${s.stepId} ${s.content.title} | ${s.proof.goalsBefore[0]?.target ?? ""} → ${s.proof.goalsAfter.map((g) => g.target).join(" ; ") || "閉じた"}`);
  console.log(l.proof.source);
} else {
  console.log(`[${sec()}] 失敗: ${res.reason}`);
}
server.stop();
process.exit(0);

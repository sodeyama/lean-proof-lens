/**
 * チューターに一度だけ聞く（動作確認用）。
 *   npx tsx scripts/ask.ts <claude|codex|fixed> <lessonId> <stepId> <質問>
 * 返答に Lean の例があれば、手元の Lean で検証した結果も出す。
 */
import { buildTutorRequest, createFixedHintProvider } from "../src/core/tutor.ts";
import { findStep } from "../src/core/lesson.ts";
import { verifyGeneratedLean } from "../src/node/generatedRunner.ts";
import { loadLessons } from "../src/node/lessons.ts";
import { createClaudeProvider, createCodexProvider } from "../src/node/tutorProviders.ts";

const [providerId = "fixed", lessonId = "de-morgan", stepId = "dm.unfold", ...q] = process.argv.slice(2);
const { lessons } = loadLessons();
const get = (id: string) => lessons.find((l) => l.content.id === id);
const provider = providerId === "claude" ? createClaudeProvider(get) : providerId === "codex" ? createCodexProvider(get) : createFixedHintProvider(get);
const lesson = get(lessonId)!;
const step = findStep(lesson, stepId)!;
const req = buildTutorRequest(lesson, step, q.join(" ") || "なぜここで「または」が「かつ」になる？", { requestId: "cli" });
const t0 = Date.now();
const reply = await provider.ask(req);
console.log(JSON.stringify(reply, null, 2));
console.log(`(${((Date.now() - t0) / 1000).toFixed(1)}s)`);
if (reply.lean) {
  const res = await verifyGeneratedLean(reply.lean, { title: "例", question: req.question });
  console.log("Lean 検証:", res.kind, res.kind === "rejected" ? res.reason : res.kind === "failed" ? res.problems : res.lesson.steps.map((s) => `${s.stepId}: ${s.proof.goalsBefore[0]?.target ?? ""}`));
}

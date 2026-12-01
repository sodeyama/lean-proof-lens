/**
 * カリキュラムの「予定」の節を、まとめて教材にする（AI が案を作り、常駐の Lean で検証し、受理されたものだけを保存）。
 *   npx tsx scripts/make-curriculum.ts [claude|codex] [予定の id …]
 * すでに作ってある節（保存先に同じ planId の教材がある）は飛ばす。保存先は LPL_DATA_DIR か ~/.local/share/lean-proof-lens。
 */
import { join } from "node:path";
import { LeanServer } from "../src/node/leanServer.ts";
import { generatedDir, loadCurricula, loadGeneratedLessons, makeLesson } from "../src/node/lessonMaker.ts";
import { CONTENT_DIR, PRIVATE_COURSES_DIR } from "../src/node/paths.ts";
import { createClaudeProvider, createCodexProvider } from "../src/node/tutorProviders.ts";

const [which = "claude", ...only] = process.argv.slice(2);
const provider = which === "codex" ? createCodexProvider(() => undefined) : createClaudeProvider(() => undefined);
const done = new Set(loadGeneratedLessons().lessons.flatMap((l) => (l.content.planId ? [l.content.planId] : [])));
const plans = [...loadCurricula(join(CONTENT_DIR, "courses")), ...loadCurricula(PRIVATE_COURSES_DIR)].flatMap((c) =>
  c.chapters.flatMap((ch) => ch.sections.flatMap((sec) => sec.planned.map((p) => ({ p, course: c.title, where: `第${ch.n}章 §${sec.n} ${sec.title}` })))),
);
const todo = plans.filter((x) => !done.has(x.p.id) && (only.length === 0 || only.includes(x.p.id)));
console.log(`予定 ${plans.length} 節のうち、作るもの ${todo.length}（作成済み ${done.size}）。保存先 ${generatedDir()}`);
const server = new LeanServer();
const t0 = Date.now();
const sec = () => `${Math.round((Date.now() - t0) / 1000)}s`;
await server.start();
let ok = 0;
for (const { p, course, where } of todo) {
  const res = await makeLesson(p.topic, {
    provider,
    extract: (code) => server.check(code, "Generated.lean"),
    planId: p.id,
    course,
    currentLesson: `${course} ${where}`,
    onProgress: (x) => console.log(`[${sec()}] ${p.id} ${x.stage}（${x.attempt} 回目）`),
  });
  if (res.ok) {
    ok++;
    console.log(`[${sec()}] ✓ ${where}：${res.lesson.content.title}（${res.attempts} 回目・${res.lesson.steps.length} 手）`);
  } else console.log(`[${sec()}] ✗ ${where}：${res.reason.slice(0, 200)}`);
}
console.log(`完了：${ok}/${todo.length} を教材にした（${sec()}）`);
server.stop();
process.exit(0);

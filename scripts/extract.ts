/**
 * 教材の .lean を Lean で実際に処理し、ソース範囲と前後のゴールを content/generated/<id>.proof.json に書く。
 * 検証（sorry / admit / 独自 axiom / 未完のゴール / 印の漏れ）に一つでも失敗したら終了コード 1。
 *   npm run lean:extract            すべての教材
 *   npm run lean:extract -- de-morgan
 *   npm run lean:extract -- --server [id…]   常駐の Lean を 1 つ立て、Mathlib を一度だけ読み込んでまとめて処理する
 *                                           （import は行番号を変えずに import Mathlib にする。最終確認は lean:check で lake を使う）
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildProofData } from "../src/core/proofData.ts";
import { extract, mathlibRev, sha256 } from "../src/node/lean.ts";
import { LeanServer, wholeMathlibKeepingLines } from "../src/node/leanServer.ts";
import { lessonSources } from "../src/node/lessons.ts";
import { LEAN_DIR } from "../src/node/paths.ts";

const args = process.argv.slice(2);
const useServer = args.includes("--server");
const only = args.filter((a) => a !== "--server");
let failed = false;
const server = useServer ? new LeanServer() : null;
if (server) await server.start();
for (const { content: lesson, generatedDir } of lessonSources()) {
  if (only.length > 0 && !only.includes(lesson.id)) continue;
  const source = readFileSync(join(LEAN_DIR, lesson.leanFile), "utf8");
  const raw = server ? await server.check(wholeMathlibKeepingLines(source), lesson.leanFile) : await extract(lesson.leanFile);
  const data = buildProofData(raw, {
    lessonFile: lesson.leanFile,
    source,
    sourceHash: sha256(source),
    mathlibRev: mathlibRev(),
  });
  writeFileSync(join(generatedDir, `${lesson.id}.proof.json`), JSON.stringify(data, null, 2) + "\n");
  const axioms = Object.entries(data.report.axiomsByDecl)
    .map(([d, a]) => `${d.split(".").pop()}: ${a.length ? a.join(", ") : "なし"}`)
    .join(" / ");
  console.log(`${data.report.verified ? "OK  " : "FAIL"} ${lesson.id}  steps=${data.steps.length}  公理 ${axioms}`);
  for (const p of data.report.problems) console.log(`     - ${p}`);
  if (!data.report.verified) failed = true;
}
server?.stop();
process.exit(failed ? 1 : 0);

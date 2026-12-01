/**
 * 受入検査（Lean 側）：npm run lean:check
 * 1. 固定した Lean / Mathlib で教材をビルドする（lake build）
 * 2. 抽出をやり直し、content/generated の JSON と完全に一致するか確かめる（再現性・表示データ = ビルド結果）
 * 3. sorry・admit・独自 axiom・未完のゴールを含む偽の教材を実際に Lean にかけ、検査が弾くことを確かめる
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildProofData } from "../src/core/proofData.ts";
import { extract, mathlibRev, run, sha256 } from "../src/node/lean.ts";
import { readLessonContents } from "../src/node/lessons.ts";
import { GENERATED_DIR, LEAN_DIR } from "../src/node/paths.ts";

let failed = false;
const fail = (m: string) => { console.log(`FAIL ${m}`); failed = true; };
const ok = (m: string) => console.log(`OK   ${m}`);

const toolchain = readFileSync(join(LEAN_DIR, "lean-toolchain"), "utf8").trim();
console.log(`toolchain ${toolchain} / mathlib ${mathlibRev()}`);

const build = await run("lake", ["build"], { cwd: LEAN_DIR, timeoutMs: 1_800_000 });
if (build.code !== 0) fail(`lake build\n${build.stdout.slice(-3000)}${build.stderr.slice(-2000)}`);
else ok("lake build（教材と抽出器）");

for (const lesson of readLessonContents()) {
  const source = readFileSync(join(LEAN_DIR, lesson.leanFile), "utf8");
  const raw = await extract(lesson.leanFile);
  const data = buildProofData(raw, { lessonFile: lesson.leanFile, source, sourceHash: sha256(source), mathlibRev: mathlibRev() });
  const fresh = JSON.stringify(data, null, 2) + "\n";
  const committed = readFileSync(join(GENERATED_DIR, `${lesson.id}.proof.json`), "utf8");
  if (!data.report.verified) fail(`${lesson.id}: 検証に失敗 ${data.report.problems.join(" / ")}`);
  else if (fresh !== committed) fail(`${lesson.id}: 抽出をやり直した結果が content/generated と違う（npm run lean:extract で更新）`);
  else ok(`${lesson.id}: 検証済み・抽出結果が一致（${data.steps.length} 手）`);
}

// 検査が本当に弾くか（陰性対照）
const bad: Record<string, string> = {
  sorry: "theorem t (p : Prop) (hp : p) : p ∧ p := by\n  -- @step a\n  constructor\n  -- @step b\n  · exact hp\n  -- @step c\n  · sorry\n",
  admit: "theorem t (p : Prop) (hp : p) : p ∧ p := by\n  -- @step a\n  constructor\n  -- @step b\n  · exact hp\n  -- @step c\n  · admit\n",
  axiom: "axiom cheat : 1 = 2\ntheorem t : 1 = 2 := by\n  -- @step a\n  exact cheat\n",
  unsolved: "theorem t (p : Prop) (hp : p) : p ∧ p := by\n  -- @step a\n  constructor\n  -- @step b\n  exact hp\n",
};
const dir = mkdtempSync(join(tmpdir(), "lpl-check-"));
try {
  for (const [name, body] of Object.entries(bad)) {
    const file = join(dir, `Bad_${name}.lean`);
    const src = `import Mathlib.Data.Set.Basic\n\n${body}`;
    writeFileSync(file, src);
    const data = buildProofData(await extract(file), { lessonFile: file, source: src, sourceHash: sha256(src), mathlibRev: mathlibRev() });
    if (data.report.verified) fail(`陰性対照 ${name} を検証済みと判定した`);
    else ok(`陰性対照 ${name} を弾いた: ${data.report.problems[0]}`);
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);

/**
 * 自分で書く練習の通し試験：常駐の Lean を起動し、教材の定理に対して
 * 誤った証明・途中の証明・正しい証明を検査して、読み解いた結果を表示する。
 *   npx tsx scripts/practice-e2e.ts
 */
import { buildAttempt, practiceSource, practiceTemplate, readPractice } from "../src/core/practice.ts";
import { LeanServer } from "../src/node/leanServer.ts";
import { loadLessons } from "../src/node/lessons.ts";

const { lessons } = loadLessons();
const l = lessons.find((x) => x.content.id === "de-morgan")!;
const t = practiceTemplate(l, l.content.parts[0]!);
const server = new LeanServer();
const t0 = Date.now();
server.onStatus((s) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${s.state}: ${s.message}`));
await server.start();
const cases: [string, string][] = [
  ["誤り（名前違い）", "  ext x\n  simp only [mem_compl_iff, mem_union, mem_inter_iff]\n  exact hx"],
  ["途中", "  ext x\n  simp only [mem_compl_iff, mem_union, mem_inter_iff]\n  constructor"],
  ["余計な行", "  ext x\n  simp\n  constructor\n  intro h\n  exact h"],
  ["正しい", "  ext x\n  simp only [mem_compl_iff, mem_union, mem_inter_iff]\n  constructor\n  · intro h\n    exact ⟨fun hA => h (Or.inl hA), fun hB => h (Or.inr hB)⟩\n  · rintro ⟨hA, hB⟩ (h | h)\n    · exact hA h\n    · exact hB h"],
];
for (const [name, body] of cases) {
  const s = Date.now();
  const raw = await server.check(practiceSource(t, body));
  const r = readPractice(t, body, raw);
  const lines = body.split("\n");
  const a = buildAttempt(l, t, body, r, lines.length - 1);
  console.log(`\n== ${name}（${Date.now() - s} ms）: ${r.status}`);
  for (const m of r.messages) console.log(`  ${m.line + 1} 行目 ${m.severity}: ${m.ja ?? m.text.split("\n")[0]}`);
  console.log(`  状態: ${a.goals.split("\n").slice(-1)[0] || "(なし)"}  照合: ${a.matchedStepId ?? "なし"}`);
  console.log(`  固定の講評: ${a.fixedFeedback.answer} / ${a.fixedFeedback.reason ?? ""} / ${a.fixedFeedback.hint ?? ""}`);
}
server.stop();
process.exit(0);

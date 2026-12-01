import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildProofData, findStepMarkers, stripCommentsAndStrings, type RawExtraction } from "../src/core/proofData.ts";
import { sha256 } from "../src/node/lean.ts";
import { LEAN_DIR } from "../src/node/paths.ts";
import { lessons } from "./helpers.ts";

describe("教材の証明データ（Lean のビルドから生成したもの）", () => {
  it("すべての教材が検証を通り、sorry・admit・独自 axiom・未完のゴールがない", () => {
    for (const l of lessons()) {
      expect(l.proof.report.problems, l.content.id).toEqual([]);
      expect(l.proof.report.verified).toBe(true);
      expect(l.proof.messages.filter((m) => m.severity !== "information")).toEqual([]);
      const code = stripCommentsAndStrings(l.proof.source);
      expect(code).not.toMatch(/\b(sorry|admit)\b/);
      expect(code).not.toMatch(/^\s*axiom\b/m);
      for (const axs of Object.values(l.proof.report.axiomsByDecl)) {
        for (const a of axs) expect(["propext", "Classical.choice", "Quot.sound"]).toContain(a);
      }
    }
  });

  it("表示する証明データは、いまの .lean ソースから作ったもの（ハッシュが一致）", () => {
    for (const l of lessons()) {
      const src = readFileSync(join(LEAN_DIR, l.content.leanFile), "utf8");
      expect(l.proof.source).toBe(src);
      expect(l.proof.sourceHash).toBe(sha256(src));
      expect(l.warnings).toEqual([]);
    }
  });

  it("Lean と Mathlib の版が固定されている", () => {
    const toolchain = readFileSync(join(LEAN_DIR, "lean-toolchain"), "utf8").trim();
    expect(toolchain).toBe("leanprover/lean4:v4.30.0");
    for (const l of lessons()) {
      expect(l.proof.leanVersion).toMatch(/^4\.30\.0/);
      expect(l.proof.mathlibRev).toMatch(/^v4\.30\.0 \([0-9a-f]{40}\)$/);
    }
  });

  it("ド・モルガン (A∪B)ᶜ = Aᶜ∩Bᶜ は排中律を使わず、対の法則は使う（Lean の公理の検査）", () => {
    const dm = lessons().find((l) => l.content.id === "de-morgan")!;
    expect(dm.proof.report.axiomsByDecl["LeanProofLens.DeMorgan.compl_union_eq"]).not.toContain("Classical.choice");
    expect(dm.proof.report.axiomsByDecl["LeanProofLens.DeMorgan.compl_inter_eq"]).toContain("Classical.choice");
  });

  it("一手は複数行にまたがれ、分岐で複数のゴールを持てる", () => {
    const dm = lessons().find((l) => l.content.id === "de-morgan")!;
    const notA = dm.steps.find((s) => s.stepId === "dm.fwd.notA")!;
    expect(notA.proof.range.end.line).toBeGreaterThan(notA.proof.range.start.line);
    expect(notA.proof.tactics.length).toBe(2);
    const split = dm.steps.find((s) => s.stepId === "dm.split")!;
    expect(split.proof.goalsAfter.map((g) => g.case)).toEqual(["h.mp", "h.mpr"]);
  });
});

const pos = (line: number, col = 0) => ({ line, col });
const goal = (target: string) => ({ case: null, hyps: [], target, pp: `⊢ ${target}` });
function raw(over: Partial<RawExtraction> = {}): RawExtraction {
  return {
    format: "lean-proof-lens/raw-extraction",
    formatVersion: 1,
    leanVersion: "4.30.0",
    file: "X.lean",
    commands: [{ kind: "Lean.Parser.Command.declaration", start: pos(1), end: pos(4, 10) }],
    tactics: [
      { kind: "Lean.Parser.Term.byTactic", start: pos(1, 30), end: pos(4, 10), goalsBefore: [goal("P")], goalsAfter: [] },
      { kind: "Lean.Parser.Tactic.exact", start: pos(3, 2), end: pos(3, 10), goalsBefore: [goal("P")], goalsAfter: [] },
    ],
    messages: [],
    declarations: [{ name: "T.t", kind: "theorem", axioms: [] }],
    ...over,
  };
}
const SRC = "theorem t : P := by\n  -- @step s1\n  exact h\n";
const opts = { lessonFile: "X.lean", source: SRC, sourceHash: "h", mathlibRev: null };

describe("raw → ProofData の検査", () => {
  it("正常なら verified", () => {
    const d = buildProofData(raw(), opts);
    expect(d.report.problems).toEqual([]);
    expect(d.steps.map((s) => s.stepId)).toEqual(["s1"]);
    expect(findStepMarkers(SRC)).toEqual([{ stepId: "s1", line: 2, col: 2 }]);
  });
  it("sorry の警告があれば検証済みにしない", () => {
    const d = buildProofData(raw({ messages: [{ severity: "warning", pos: pos(1), text: "declaration uses 'sorry'" }] }), opts);
    expect(d.report.verified).toBe(false);
  });
  it("sorryAx や独自の公理に依存していれば検証済みにしない", () => {
    expect(buildProofData(raw({ declarations: [{ name: "T.t", kind: "theorem", axioms: ["sorryAx"] }] }), opts).report.verified).toBe(false);
    expect(buildProofData(raw({ declarations: [{ name: "T.ax", kind: "axiom", axioms: ["T.ax"] }] }), opts).report.axiomsOk).toBe(false);
  });
  it("ゴールが残っていれば（未完）検証済みにしない", () => {
    const r = raw();
    r.tactics[0]!.goalsAfter = [goal("P")];
    r.messages = [{ severity: "error", pos: pos(1), text: "unsolved goals" }];
    const d = buildProofData(r, opts);
    expect(d.report.verified).toBe(false);
    expect(d.report.problems.join()).toMatch(/ゴールが残って/);
  });
  it("ソースの sorry はコメントの中なら問わない", () => {
    const d = buildProofData(raw(), { ...opts, source: SRC + "-- sorry はコメント\n" });
    expect(d.report.verified).toBe(true);
    const d2 = buildProofData(raw(), { ...opts, source: SRC + "example : P := sorry\n" });
    expect(d2.report.verified).toBe(false);
  });
  it("印に対応するタクティクが無ければ問題にする", () => {
    const d = buildProofData(raw(), { ...opts, source: "theorem t : P := by\n  -- @step s1\n  exact h\n  -- @step s2\n" });
    expect(d.report.problems.join()).toMatch(/s2/);
  });
});

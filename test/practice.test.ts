import { describe, expect, it } from "vitest";
import { backspace, editorFrom, editorText, insertText, move, newline } from "../src/core/editor.ts";
import { explainLeanMessage, goalsAtLine, matchReferenceStep, practiceSource, practiceTemplate, prefixLineCount, readPractice } from "../src/core/practice.ts";
import type { RawExtraction } from "../src/core/proofData.ts";
import { lesson } from "./helpers.ts";

const type = (text: string, start = "") => editorText(insertText(editorFrom(start), text));

describe("練習の編集", () => {
  it("\\名前 を Lean の記号にする（空白や記号を打った時点で）", () => {
    expect(type("x \\in A \\and x \\notin B ")).toBe("x ∈ A ∧ x ∉ B ");
    expect(type("(A \\cup B)\\^c ")).toBe("(A ∪ B)ᶜ ");
    expect(type("exact \\<h1, h2\\>")).toBe("exact ⟨h1, h2⟩");
    expect(type("\\. intro h")).toBe("· intro h");
    expect(type("\\unknown ")).toBe("\\unknown ");
  });

  it("改行で字下げを引き継ぎ、「· 」の次は一段深くする", () => {
    let e = insertText(editorFrom(""), "  constructor");
    e = newline(e);
    e = insertText(e, "\\. intro h");
    e = newline(e);
    expect(editorText(e)).toBe("  constructor\n  · intro h\n    ");
    e = backspace(e);
    expect(editorText(e)).toBe("  constructor\n  · intro h\n  ");
    e = move(move(e, "up"), "end");
    expect(e.row).toBe(1);
  });
});

describe("練習の雛形と検査結果", () => {
  const l = lesson("de-morgan");
  const t = practiceTemplate(l, l.content.parts[0]!);

  it("定理の主張だけを残し、名前を example にする", () => {
    expect(t.prefix).toContain("import Mathlib");
    expect(t.prefix).toContain("open Set");
    expect(t.prefix.trim().endsWith("example (A B : Set α) : (A ∪ B)ᶜ = Aᶜ ∩ Bᶜ := by")).toBe(true);
    expect(practiceSource(t, "  ext x")).toMatch(/:= by\n  ext x\n$/);
  });

  it("Lean のエラーを学習者の行に対応させ、日本語の説明を付ける", () => {
    const off = prefixLineCount(t);
    const g = (target: string) => ({ case: null, hyps: [], target, pp: `⊢ ${target}` });
    const raw: RawExtraction = {
      format: "lean-proof-lens/raw-extraction", formatVersion: 1, leanVersion: "4.30.0", file: "x", commands: [],
      tactics: [
        { kind: "Lean.Elab.Tactic.ext", start: { line: off + 1, col: 2 }, end: { line: off + 1, col: 7 }, goalsBefore: [g("(A ∪ B)ᶜ = Aᶜ ∩ Bᶜ")], goalsAfter: [g("x ∈ (A ∪ B)ᶜ ↔ x ∈ Aᶜ ∩ Bᶜ")] },
      ],
      messages: [
        { severity: "error", pos: { line: off + 2, col: 2 }, text: "unknown identifier 'hx'" },
        { severity: "error", pos: { line: off, col: 40 }, text: "unsolved goals\nx : α\n⊢ …" },
      ],
      declarations: [],
    };
    const r = readPractice(t, "  ext x\n  exact hx", raw);
    expect(r.status).toBe("error");
    expect(r.messages[0]).toMatchObject({ line: 1, ja: expect.stringContaining("「hx」という名前") });
    expect(r.messages[1]!.line).toBe(1); // 主張の位置の unsolved goals は最後の行へ
    expect(goalsAtLine(r, 1)?.fromLine).toBe(0);
    expect(goalsAtLine(r, 1)?.goals[0]!.target).toContain("↔");
  });

  it("学習者のゴールと同じ状態の教材の手を見つける", () => {
    const step = l.steps.find((s) => s.part.id === "union" && s.index > 0)!;
    const found = matchReferenceStep(l, "union", step.proof.goalsBefore[0]!);
    expect(found?.part.id).toBe("union");
  });

  it("よくあるエラーの説明", () => {
    expect(explainLeanMessage("No goals to be solved")).toContain("要りません");
    expect(explainLeanMessage("invalid field 'foo', the environment does not contain")).toContain(".foo");
    expect(explainLeanMessage("something new")).toBeNull();
  });
});

describe("Lean 4.30 の実際の出力", () => {
  it("Unknown identifier `hx` の形（大文字・逆引用符）も説明する", () => {
    expect(explainLeanMessage("Unknown identifier `hx`")).toContain("「hx」という名前");
  });

  it("¬x ∈ A と x ∉ A の表記の違いがあっても、教材の手と照合できる", () => {
    const l = lesson("de-morgan");
    const step = l.steps.find((s) => s.part.id === "union" && s.proof.goalsBefore.some((g) => g.target.includes("¬x ∈ A")))!;
    const g = step.proof.goalsBefore[0]!;
    const alt = { ...g, target: g.target.replace(/¬x ∈ A/g, "x ∉ A").replace(/¬x ∈ B/g, "x ∉ B") };
    expect(matchReferenceStep(l, "union", alt)?.stepId).toBe(step.stepId);
  });
});

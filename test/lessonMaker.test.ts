import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseInput } from "../src/core/commands.ts";
import type { RawExtraction } from "../src/core/proofData.ts";
import type { TutorProvider } from "../src/core/tutor.ts";
import { lessonRules, loadGeneratedLessons, makeLesson } from "../src/node/lessonMaker.ts";
import { lessons } from "./helpers.ts";

const GOOD = `import Mathlib

theorem my_id (P : Prop) (h : P) : P := by
  -- @step s1
  exact h
`;

/** GOOD を Lean が処理したときの形をまねた抽出結果 */
function fakeRaw(code: string): RawExtraction {
  const lines = code.split("\n");
  const exactLine = lines.findIndex((l) => l.trim() === "exact h") + 1;
  const thmLine = lines.findIndex((l) => l.startsWith("theorem")) + 1;
  const byCol = lines[thmLine - 1]!.indexOf("by");
  const goal = { case: null, hyps: [{ name: "P", type: "Prop", inaccessible: false }, { name: "h", type: "P", inaccessible: false }], target: "P", pp: "P : Prop\nh : P\n⊢ P" };
  return {
    format: "lean-proof-lens/raw-extraction", formatVersion: 1, leanVersion: "4.30.0", file: "Generated.lean",
    commands: [{ kind: "Lean.Parser.Command.declaration", start: { line: thmLine, col: 0 }, end: { line: exactLine, col: 9 } }],
    tactics: [
      { kind: "Lean.Parser.Term.byTactic", start: { line: thmLine, col: byCol }, end: { line: exactLine, col: 9 }, goalsBefore: [goal], goalsAfter: [] },
      { kind: "Lean.Parser.Tactic.exact", start: { line: exactLine, col: 2 }, end: { line: exactLine, col: 9 }, goalsBefore: [goal], goalsAfter: [] },
    ],
    messages: [],
    declarations: [{ name: "my_id", kind: "theorem", axioms: [] }],
  };
}

function draft(lean: string) {
  return {
    title: "仮定をそのまま使う", intro: "P を仮定すれば P。", learn: ["exact"], statement: { ja: "P なら P", tex: "P \\to P" },
    theoremName: "my_id", lean,
    steps: [{ stepId: "s1", title: "仮定を使う", text: "仮定 $h : P$ がそのまま答え。", tex: "P", changed: "ゴールが閉じる", why: "示すものが仮定にある", syntax: "exact h", hint: "仮定を見て" }],
    checks: ["exact h の後、ゴールはどうなる？"],
  };
}

describe("チャットから教材を作る", () => {
  it("「〇〇の教材を作って」を教材づくりの頼みとして読む", () => {
    const l = lessons()[0]!;
    expect(parseInput("偶数どうしの和は偶数、の教材を作って", l)).toMatchObject({ kind: "meta", name: "make" });
    expect(parseInput("/make 単射の合成", l)).toMatchObject({ kind: "meta", name: "make", arg: "単射の合成" });
    expect(parseInput("ここは何をしてる？", l).kind).toBe("question");
  });

  it("危ない Lean は検証に回さず、理由を渡して作り直させる。受理されたら教材にして保存し、次回読み込める", async () => {
    const prompts: string[] = [];
    let n = 0;
    const provider = {
      id: "fake", label: "fake", external: true, destination: "", isAI: true,
      ask: async () => { throw new Error("unused"); },
      generate: async (_s: string, prompt: string) => {
        prompts.push(prompt);
        return draft(n++ === 0 ? GOOD.replace("exact h", "sorry") : GOOD);
      },
    } as unknown as TutorProvider;
    const extracted: string[] = [];
    process.env.LPL_DATA_DIR = mkdtempSync(join(tmpdir(), "lpl-gen-"));
    try {
      const stages: string[] = [];
      const res = await makeLesson("仮定をそのまま使う教材を作って", {
        provider,
        extract: async (code) => (extracted.push(code), fakeRaw(code)),
        onProgress: (p) => stages.push(`${p.stage}${p.attempt}`),
        now: () => new Date("2026-12-01T06:00:00Z"),
      });
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.attempts).toBe(2);
      expect(prompts[1]).toContain("Lean が受理しなかった");
      expect(prompts[1]).toContain("未完の証明");
      expect(extracted.length).toBe(1); // sorry 入りは Lean に回さない
      expect(stages).toEqual(["drafting1", "repairing2", "checking2", "saving2"]);
      expect(res.lesson.generated).toBe(true);
      expect(res.lesson.content.course).toBe("チャットから作った教材");
      expect(res.lesson.steps[0]!.content.title).toBe("仮定を使う");
      expect(res.lesson.steps[0]!.proof.goalsBefore[0]!.target).toBe("P"); // ゴールは Lean の出力
      const again = loadGeneratedLessons(join(process.env.LPL_DATA_DIR!, "generated"));
      expect(again.errors).toEqual([]);
      expect(again.lessons.map((l) => l.content.title)).toEqual(["仮定をそのまま使う"]);
    } finally {
      delete process.env.LPL_DATA_DIR;
    }
  });

  it("教材の決まりは SKILL.md の印の間から読み、AI への指示に入れる（定理の教材か、式のページか）", async () => {
    const rules = lessonRules();
    expect(rules).toContain("## 形を選ぶ");
    expect(rules).toContain("## 式のページの決まり");
    expect(rules).not.toContain("リポジトリで教材を足す手順"); // Claude Code 向けの手順は渡さない
    const systems: string[] = [];
    const provider = {
      id: "fake", label: "fake", external: true, destination: "", isAI: true,
      ask: async () => { throw new Error("unused"); },
      generate: async (system: string) => (systems.push(system), draft(GOOD)),
    } as unknown as TutorProvider;
    const res = await makeLesson("x", { provider, extract: async (code) => fakeRaw(code), save: false });
    expect(res.ok).toBe(true);
    expect(systems[0]).toContain("# 教材の決まり");
    expect(systems[0]).toContain("式の意味を理解する");
  });

  it("式のページの案：部品と道筋になり、theorem の名前は Lean の宣言に、数表は図になる。印に中身が無ければ作り直させる", async () => {
    const factor = (id: string, evidence: string, theorem = "", values = { var: "", at: [] as number[], rows: [] as { label: string; expr: string }[] }) =>
      ({ id, title: id.startsWith("r") ? `${id} の段` : "", steps: id.startsWith("r") ? [{ say: "P を仮定する。", eq: "P \\to P" }] : [], summary: id.startsWith("r") ? "仮定がそのまま答え" : "", refs: id.startsWith("r") ? ["p"] : [], expr: id, tex: id === "p" ? "P" : "", means: `${id} の意味`, why: `${id} のなぜ`, lines: [], evidence, theorem, names: [], explain: `${id} の説明`, values });
    const formulaDraft = (theorem: string) => ({
      ...draft(GOOD),
      kind: "formula",
      formula: {
        title: "P の式", statement: { ja: "P を読む", tex: "P \\to P" }, why: [{ id: "1", q: "なぜ P なのか", a: "仮定だから", points: ["P を仮定した。"], refs: ["r1"] }, { id: "2", q: "何を示す式か", a: "P なら P", points: ["含意の一番小さな例。"], refs: [] }],
        factors: [factor("p", "proved", theorem), factor("num", "sampled", "", { var: "h", at: [1, 0.1], rows: [{ label: "2+h", expr: "2+h" }] })],
        route: [factor("r1", "explained")],
      },
    });
    const prompts: string[] = [];
    let n = 0;
    const provider = {
      id: "fake", label: "fake", external: true, destination: "", isAI: true,
      ask: async () => { throw new Error("unused"); },
      generate: async (_s: string, prompt: string) => (prompts.push(prompt), formulaDraft(n++ === 0 ? "no_such_theorem" : "my_id")),
    } as unknown as TutorProvider;
    const res = await makeLesson("P の意味を理解したい", { provider, extract: async (code) => fakeRaw(code), save: false, rules: "" });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.attempts).toBe(2);
    expect(prompts[1]).toMatch(/「Lean で証明」なのに decls が無い/);
    const f = res.lesson.content.formulas![0]!;
    expect(f.factors[0]).toMatchObject({ evidence: "proved", decls: ["my_id"], tex: "P" });
    expect(f.factors[1]!.figureIds).toEqual(["f.f.num"]);
    expect(res.lesson.content.figures![0]).toMatchObject({ kind: "values", var: "h" });
    expect(f.route!.map((x) => x.id)).toEqual(["r.r1"]);
    expect(f.route![0]).toMatchObject({ title: "r1 の段", summary: "仮定がそのまま答え", refs: ["f.p"] });
    expect(f.why![0]).toMatchObject({ q: "なぜ P なのか", refs: ["r.r1"] });
  });

  it("AI でないチューターでは作れない", async () => {
    const res = await makeLesson("x", { provider: { id: "fixed", label: "固定ヒント", external: false, destination: "", isAI: false, ask: async () => { throw new Error(); } }, extract: async () => { throw new Error(); } });
    expect(res.ok).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import { joinLesson, stepAtLine, stepsForTex, validateLesson } from "../src/core/lesson.ts";
import { initialState, reduce } from "../src/core/state.ts";
import { lessons } from "./helpers.ts";

describe("数式・図・Lean の対応（双方向）", () => {
  it("数式の断片 → その手の Lean 範囲、Lean の各行 → その行を含む手、が一致する", () => {
    for (const l of lessons()) {
      for (const s of l.steps) {
        for (const t of s.content.texIds) expect(stepsForTex(l, t).map((x) => x.stepId)).toContain(s.stepId);
        const r = s.proof.range;
        for (let line = r.start.line; line <= r.end.line; line++) {
          const hit = stepAtLine(l, line)!;
          // その行を含む最も狭い手。入れ子でなければ自分自身
          expect(hit.proof.range.start.line).toBeGreaterThanOrEqual(r.start.line);
          expect(hit.proof.range.end.line).toBeLessThanOrEqual(r.end.line);
        }
      }
    }
  });

  it("Lean の行を選ぶと、その手（数式と図の領域を含む）が選ばれる", () => {
    const ls = lessons();
    const li = ls.findIndex((l) => l.content.id === "de-morgan");
    const l = ls[li]!;
    const target = l.steps.find((s) => s.stepId === "dm.bwd.cases")!;
    const st = reduce(initialState(li), { type: "select_line", line: target.proof.range.start.line }, ls);
    const sel = l.steps[st.stepIndex]!;
    expect(sel.stepId).toBe("dm.bwd.cases");
    expect(sel.content.diagramRegions).toEqual(["a", "b", "ab"]);
    expect(sel.tex.map((t) => t.id)).toEqual(["dm.cases"]);
  });

  it("前へ／次へで、前後の状態がつながる（ある手の後 = 次の手の前、同じ枝の中で）", () => {
    const l = lessons().find((x) => x.content.id === "de-morgan")!;
    const a = l.steps.find((s) => s.stepId === "dm.ext")!;
    const b = l.steps[a.index + 1]!;
    expect(b.proof.goalsBefore[0]!.pp).toBe(a.proof.goalsAfter[0]!.pp);
  });

  it("対応が崩れた教材は読み込みで止める", () => {
    const l = lessons()[0]!;
    const broken = { ...l.content, steps: l.content.steps.map((s, i) => (i === 0 ? { ...s, stepId: "nope", texIds: ["missing"], diagramRegions: ["zzz"] } : s)) };
    const errs = validateLesson(broken, l.proof);
    expect(errs.join("\n")).toMatch(/nope/);
    expect(errs.join("\n")).toMatch(/missing/);
    expect(errs.join("\n")).toMatch(/zzz/);
    expect(() => joinLesson(broken, l.proof)).toThrow();
  });
});

describe("1 ページ 1 定理", () => {
  it("手の位置は、何番目の定理の何手目かで数える。定理をまたぐと知らせる", async () => {
    const { pageOf, pageFirstStep, pageLabel } = await import("../src/core/lesson.ts");
    const all = lessons();
    const li = all.findIndex((l) => l.content.id === "de-morgan");
    const dm = all[li]!;
    expect(pageOf(dm, 0)).toMatchObject({ page: 0, pages: 2, inPage: 0, count: 11, first: 0, last: 10 });
    expect(pageOf(dm, 11)).toMatchObject({ page: 1, pages: 2, inPage: 0, count: 8, first: 11, last: 18 });
    expect(pageFirstStep(dm, 1)?.index).toBe(11);
    expect(pageFirstStep(dm, 2)).toBeUndefined();
    expect(pageLabel(dm, 11)).toBe("定理 2/2：対の法則 (A ∩ B)ᶜ = Aᶜ ∪ Bᶜ");
    // どの教材も、ページの手は続いた番号で並ぶ（定理が交互に出てこない）
    for (const l of all) for (const s of l.steps) {
      const p = pageOf(l, s.index);
      expect(s.index - p.first).toBe(p.inPage);
    }
    let st = { ...initialState(), lessonIndex: li, stepIndex: 10 };
    st = reduce(st, { type: "command", command: { name: "next_step" } }, all);
    expect(st.stepIndex).toBe(11);
    expect(st.notice?.text).toBe("定理 2/2：対の法則 (A ∩ B)ᶜ = Aᶜ ∪ Bᶜ のページに移りました。");
  });
});

import { describe, expect, it } from "vitest";
import { migrateProgress } from "../src/node/progress.ts";

describe("学習の記録", () => {
  it("まとめた教材へ、古い教材の記録を引き継ぐ（まとめた先に記録が無いときだけ）", () => {
    const old = {
      "linear-zero": { visited: ["lz.smul"], checks: 1, lastStepId: "lz.smul", updatedAt: "2026-11-01T00:00:00Z" },
      "linear-ker-add": { visited: ["ka.add", "ka.hyp"], checks: 2, lastStepId: "ka.hyp", updatedAt: "2026-11-05T00:00:00Z" },
    };
    const m = migrateProgress(structuredClone(old));
    expect(m["linear-map"]).toEqual({ visited: ["lz.smul", "ka.add", "ka.hyp"], checks: 3, lastStepId: "ka.hyp", updatedAt: "2026-11-05T00:00:00Z" });
    const keep = { ...structuredClone(old), "linear-map": { visited: [], checks: 0, lastStepId: null, updatedAt: "2026-12-01T00:00:00Z" } };
    expect(migrateProgress(keep)["linear-map"]!.visited).toEqual([]);
  });
});

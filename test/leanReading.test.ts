import { describe, expect, it } from "vitest";
import { isAutoName, leanToMath, readHyp, readTarget } from "../src/core/leanReading.ts";

describe("Lean の出力を数学の記法と日本語で読む", () => {
  it("開球・開集合・∀・∃ を読む（スクリーンショットの例）", () => {
    expect(readTarget("IsOpen (Metric.ball x r)")).toBe("B(x, r) は開集合");
    expect(readTarget("∀ x_1 ∈ Metric.ball x r, ∃ ε > 0, Metric.ball x_1 ε ⊆ Metric.ball x r")).toBe(
      "B(x, r) のすべての元 x_1 について、ある ε > 0 があって、B(x_1, ε) ⊆ B(x, r)",
    );
    expect(leanToMath("f ⁻¹' U")).toBe("f⁻¹(U)");
    expect(readTarget("False")).toContain("矛盾");
  });

  it("仮定を読む（型の宣言や inst は短く）", () => {
    expect(readHyp("inst", "MetricSpace α")).toContain("α は距離空間");
    expect(readHyp("α", "Type u_1")).toContain("型");
    expect(readHyp("r", "ℝ")).toBe("r は実数");
    expect(readHyp("A", "Set α")).toBe("A は α の部分集合");
    expect(isAutoName("x_1")).toBe(true);
  });
});

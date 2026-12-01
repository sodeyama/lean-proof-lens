import { describe, expect, it } from "vitest";
import { splitInlineMath, texToUnicode } from "../src/core/tex.ts";
import { zoneCounts } from "../src/core/diagram.ts";

describe("TeX → Unicode", () => {
  it.each([
    ["(A \\cup B)^c = A^c \\cap B^c", "(A ∪ B)ᶜ = Aᶜ ∩ Bᶜ"],
    ["x\\notin A", "x ∉ A"],
    ["\\lnot (x \\in A \\lor x \\in B)", "¬(x ∈ A ∨ x ∈ B)"],
    ["s \\in \\mathcal{T}", "s ∈ 𝒯"],
    ["\\mathbb{R}", "ℝ"],
    ["x_i^2", "xᵢ²"],
    ["\\unknowncmd{y}", "\\unknowncmd y"],
  ])("%s", (tex, want) => expect(texToUnicode(tex)).toBe(want));
  it("文と数式を分ける", () => {
    expect(splitInlineMath("点 $x \\in A$ を取る")).toEqual([
      { kind: "text", text: "点 " },
      { kind: "math", text: "x ∈ A", tex: "x \\in A" },
      { kind: "text", text: " を取る" },
    ]);
  });
});

describe("速度ゾーン（半開区間）の度数", () => {
  it("境界値は上のゾーンにだけ入る", () => {
    const { zones, outside } = zoneCounts([0, 5, 10], [4.9, 5, 9.99, 10]);
    expect(zones.map((z) => z.count)).toEqual([1, 2]);
    expect(outside).toBe(1);
  });
});

import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import stringWidth from "string-width";
import { afterEach, describe, expect, it } from "vitest";
import { collectLessonMath, type MathImager } from "../src/core/mathImage.ts";
import { initialState } from "../src/core/state.ts";
import { TmathImager, detectMathImages } from "../src/node/mathImages.ts";
import { clipLine, wrapSegs } from "../src/tui/lines.tsx";
import { placeholderRow, setMathImager } from "../src/tui/math.ts";
import { headerLines, textbookLines } from "../src/tui/panes.ts";
import { lesson } from "./helpers.ts";

const PH = String.fromCodePoint(0x10eeee);

/** 決まった大きさの画像を返す偽物 */
function fakeImager(): MathImager & { asked: string[] } {
  const asked: string[] = [];
  let id = 0;
  const ids = new Map<string, number>();
  return {
    label: "fake",
    asked,
    prepare() {},
    get(tex, display) {
      asked.push(tex);
      const k = `${display}${tex}`;
      if (!ids.has(k)) ids.set(k, ++id);
      return { id: ids.get(k)!, columns: display ? 12 : 6, rows: display ? 2 : 1 };
    },
  };
}

afterEach(() => setMathImager(undefined));

describe("Kitty のプレースホルダ", () => {
  it("1 行ぶんは 桁数 × (U+10EEEE ＋ 行の結合文字 ＋ 列の結合文字) で、表示幅は桁数", () => {
    const row = placeholderRow(1, 3);
    expect([...row]).toEqual([PH, "̍", "̅", PH, "̍", "̍", PH, "̍", "̎"]);
    expect(stringWidth(row)).toBe(3);
  });

  it("画像の断片は折り返しで分けず、収まらなければ次の行へ送る", () => {
    const img = { text: placeholderRow(0, 6), atomic: true };
    const lines = wrapSegs([{ text: "あいう" }, img, { text: "えお" }], 10);
    expect(lines.length).toBe(2);
    expect(lines[1]![0]).toBe(img);
  });

  it("切り詰めでは画像の断片を途中で切らず、… にする", () => {
    const line = clipLine([{ text: "abc" }, { text: placeholderRow(0, 6), atomic: true }], 6);
    expect(line.map((s) => s.text).join("")).toBe("abc…");
  });
});

describe("教材の数式を画像で出す", () => {
  it("定理・TeX 断片・文中の $…$ を集める", () => {
    const items = collectLessonMath(lesson("de-morgan").content);
    expect(items.some((x) => x.display && x.tex.includes("\\forall"))).toBe(true);
    expect(items.some((x) => !x.display && x.tex.includes("\\cup"))).toBe(true);
  });

  it("画像が使えるとき、定理・断片・説明の数式がプレースホルダになり、色は画像 ID", () => {
    setMathImager(fakeImager());
    const l = lesson("de-morgan");
    const state = initialState(1);
    const header = headerLines(l, l.steps[0]!, state, 160, 4);
    const stmt = header[1]!.find((s) => s.atomic);
    expect(stmt?.color).toMatch(/^ansi256\(\d+\)$/);
    const body = textbookLines(l, state, 90, 60);
    const imageRows = body.filter((line) => line.some((s) => s.atomic && s.text.startsWith(PH)));
    expect(imageRows.length).toBeGreaterThanOrEqual(2);
  });

  it("t（TeX の原表記）のときは画像にせず、TeX をそのまま出す", () => {
    setMathImager(fakeImager());
    const l = lesson("de-morgan");
    const state = { ...initialState(1), showTexSource: true };
    const header = headerLines(l, l.steps[0]!, state, 160, 4);
    expect(header[1]!.some((s) => s.atomic)).toBe(false);
    expect(header[1]!.map((s) => s.text).join("")).toContain("\\cup");
  });

  it("画像が使えないときは今までどおり Unicode の文字", () => {
    const l = lesson("de-morgan");
    const state = initialState(1);
    const header = headerLines(l, l.steps[0]!, state, 160, 4);
    expect(header[1]!.map((s) => s.text).join("")).toContain("(A ∪ B)ᶜ");
  });
});

describe("tmath を呼んで端末に送る", () => {
  function fakeTmath(response: string): string {
    const dir = mkdtempSync(join(tmpdir(), "lpl-tmath-"));
    const bin = join(dir, "tmath");
    writeFileSync(bin, `#!/bin/sh\ncat > /dev/null\nprintf '%s' '${response}'\n`);
    chmodSync(bin, 0o755);
    return bin;
  }

  it("mod-render の PNG を仮想配置（U=1）で送り、同じ数式は二度描かない", () => {
    const png = "A".repeat(5000); // 4096 を超えるので 2 つに分けて送る
    const bin = fakeTmath(JSON.stringify({ v: 1, items: [{ id: "m0", ok: true, png, columns: 7, rows: 1 }] }));
    const writes: string[] = [];
    const im = new TmathImager(bin, "#ffffff", (s) => writes.push(s), false);
    const a = im.get("x^2", true);
    expect(a).toEqual({ id: 1, columns: 7, rows: 1 });
    expect(im.get("x^2", true)).toEqual(a);
    expect(writes.length).toBe(1);
    expect(writes[0]).toContain("\x1b_Ga=T,f=100,t=d,i=1,U=1,c=7,r=1,q=2,m=1;");
    expect(writes[0]).toContain("\x1b_Gm=0;");
  });

  it("tmath が描けなかった数式は undefined（文字で出す）", () => {
    const bin = fakeTmath(JSON.stringify({ v: 1, items: [{ id: "m0", ok: false, code: "invalid_latex" }] }));
    const im = new TmathImager(bin, "#ffffff", () => {}, false);
    expect(im.get("\\frac{1}{", true)).toBeUndefined();
  });

  it("tmux の中では passthrough で包む", () => {
    const bin = fakeTmath(JSON.stringify({ v: 1, items: [{ id: "m0", ok: true, png: "QUJD", columns: 1, rows: 1 }] }));
    const writes: string[] = [];
    new TmathImager(bin, "#ffffff", (s) => writes.push(s), true).get("x", false);
    expect(writes[0]!.startsWith("\x1bPtmux;\x1b\x1b_G")).toBe(true);
  });

  it("LPL_MATH_IMAGES=0 や端末でないときは使わない", () => {
    expect(detectMathImages({ LPL_MATH_IMAGES: "0" }).imager).toBeUndefined();
    const notTty = { isTTY: false } as NodeJS.WriteStream;
    expect(detectMathImages({ TERM_PROGRAM: "ghostty", LPL_TMATH_BIN: "sh" }, notTty).imager).toBeUndefined();
  });
});

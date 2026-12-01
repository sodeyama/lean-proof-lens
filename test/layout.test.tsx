import { render } from "ink-testing-library";
import stringWidth from "string-width";
import { expect, it } from "vitest";
import { createFixedHintProvider } from "../src/core/tutor.ts";
import { App } from "../src/tui/App.tsx";
import { setFigureRenderer, setMathImager } from "../src/tui/math.ts";
import { lessons } from "./helpers.ts";
const t = (ms = 200) => new Promise((x) => setTimeout(x, ms));
const strip = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, "");
/**
 * 画面のどの行も、端末の幅を超えない（超えた行は端末で折り返し、画面全体がずれて崩れる）。
 * 幅の数え方は ink と同じ string-width を使う（版が違うと ↔ などを 2 桁と数え、右の列がずれる）。
 */
it("全容・開いた手・入れ子のどれでも、行が端末の幅を超えない（数式の画像があっても）", async () => {
  // 画像の代わりに、決まった大きさの偽の画像を返す
  let id = 1;
  setMathImager({
    label: "fake",
    prepare() {},
    get: (tex, display) => ({ id: (id++ % 200) + 1, columns: Math.min(40, tex.length + 2), rows: display ? 2 : 1 }),
    png: (_key, b64, columns, rows) => (b64() ? { id: (id++ % 200) + 1, columns, rows } : undefined),
  });
  setFigureRenderer(() => "iVBORw0KGgo="); // 図も偽の PNG で出す
  let figures = 0;
  const ls = lessons();
  const report: string[] = [];
  for (const [lid, cols] of [["subset-trans", 170], ["de-morgan", 120], ["ball-open", 100]] as const) {
    const i = ls.findIndex((l) => l.content.id === lid);
    const fixed = createFixedHintProvider((x) => ls.find((l) => l.content.id === x));
    const r = render(<App lessons={ls} initialLesson={i} size={{ columns: cols, rows: 50 }} services={{ providers: [fixed] }} />);
    const check = (label: string) => {
      const lines = strip(r.lastFrame() ?? "").split("\n");
      lines.forEach((l, n) => { const w = stringWidth(l); if (w > cols) report.push(`${lid} ${cols} ${label} 行${n} 幅${w}: ${JSON.stringify(l)}`); });
      if (lines.length > 50) report.push(`${lid} ${label} 行数 ${lines.length}`);
      if (lines.some((l) => l.includes("図："))) figures++;
    };
    await t(); check("全容");
    r.stdin.write("\r"); await t(); check("手1を開いた");
    for (let k = 0; k < 3; k++) { r.stdin.write("\x1b[B"); await t(80); }
    r.stdin.write("\r"); await t(); check("入れ子");
    r.unmount();
  }
  setMathImager(undefined);
  setFigureRenderer(undefined);
  expect(report).toEqual([]);
  expect(figures).toBeGreaterThan(0); // 図が入った画面でも確かめた
}, 20000);

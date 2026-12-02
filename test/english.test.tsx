/**
 * 英語の画面（--lang en）：教材も画面の案内も英語。README の動画と同じ画面に、日本語の文字が残っていないこと
 */
import { render } from "ink-testing-library";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { setLang } from "../src/core/i18n.ts";
import { createFixedHintProvider } from "../src/core/tutor.ts";
import type { Lesson } from "../src/core/types.ts";
import { loadLessons } from "../src/node/lessons.ts";
import { App } from "../src/tui/App.tsx";

const JA = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
const tick = (ms = 60) => new Promise((r) => setTimeout(r, ms));
async function settled(frame: () => string) {
  let prev = "";
  for (let waited = 0, same = 0; waited < 3000 && same < 2; waited += 30) {
    await tick(30);
    const f = frame();
    same = f === prev ? same + 1 : 0;
    prev = f;
  }
}
/** 日本語の文字を含む行（チューター欄の右の列は除く：起動の案内は main.tsx が出す） */
const japaneseLines = (f: string, cols: number) => f.split("\n").map((l) => l.slice(0, Math.floor(cols * 0.64))).filter((l) => JA.test(l));

describe("英語の画面", () => {
  let lessons: Lesson[] = [];
  beforeAll(() => {
    process.env.LPL_LANG = "en";
    process.env.LPL_PRIVATE = "0";
    setLang("en");
    lessons = loadLessons().lessons;
  });
  afterAll(() => {
    delete process.env.LPL_LANG;
    delete process.env.LPL_PRIVATE;
    setLang("ja");
  });

  const open = async (id: string, keys: string[]) => {
    const i = lessons.findIndex((l) => l.content.id === id);
    const fixed = createFixedHintProvider((x) => lessons.find((l) => l.content.id === x));
    const cols = 170;
    const r = render(<App lessons={lessons} initialLesson={i} size={{ columns: cols, rows: 50 }} services={{ providers: [fixed] }} />);
    const frame = () => r.lastFrame() ?? "";
    await settled(frame);
    const seen: string[] = [];
    for (const k of keys) {
      r.stdin.write(k);
      await settled(frame);
      seen.push(...japaneseLines(frame(), cols));
    }
    r.unmount();
    return seen;
  };

  it("ド・モルガン：手を開き、補題と定義のカードを開いても日本語が出ない", async () => {
    expect(await open("de-morgan", ["j", "l", "j", "j", "j", "j", "l", "h", "h", "?"])).toEqual([]);
  });

  it("微分の定義：導出の段・問い・部品のカードを開いても日本語が出ない", async () => {
    expect(await open("deriv-square", ["g", "g", "l", "j", "j", "l", "h", "j", "j", "j", "j", "l", "h", "G"])).toEqual([]);
  });
});

/** 画面を一枚だけ描いて標準出力に出す（動作確認用）。npx tsx scripts/snapshot.tsx <cols> <rows> [lesson] [keys...] */
import { render } from "ink-testing-library";
import { App } from "../src/tui/App.tsx";
import { createFixedHintProvider } from "../src/core/tutor.ts";
import { loadLessons } from "../src/node/lessons.ts";

const [cols = "180", rows = "50", lessonArg = "2", ...keys] = process.argv.slice(2);
const { lessons } = loadLessons();
const providers = [createFixedHintProvider((id) => lessons.find((l) => l.content.id === id))];
const r = render(<App lessons={lessons} initialLesson={Number(lessonArg) - 1} size={{ columns: Number(cols), rows: Number(rows) }} services={{ providers }} />);
for (const k of keys) {
  r.stdin.write(k === "TAB" ? "\t" : k === "ENTER" ? "\r" : k);
  await new Promise((res) => setTimeout(res, 60));
}
await new Promise((res) => setTimeout(res, 100));
console.log(r.lastFrame());
r.unmount();

import { describe, expect, it } from "vitest";
import { libraryItems } from "../src/tui/library.ts";
import { lessons } from "./helpers.ts";

describe("教材ページの並び", () => {
  it("分野（学問のカテゴリ）→ コース → 教材の順。分野は、いちばん小さい教材の順で並ぶ", () => {
    const pub = lessons().filter((l) => !l.content.leanFile.includes("/Private/"));
    const { rows } = libraryItems(pub, []);
    const fields = rows.flatMap((r) => (r.kind === "field" ? [r.text] : []));
    expect(fields.slice(0, 3)).toEqual(["集合と位相", "数と式", "統計学"]);
    expect(new Set(fields).size).toBe(fields.length); // 同じ分野が二度出ない
    // 統計学の下に、記述統計・多変量解析・ベイズ統計のコース
    const i = rows.findIndex((r) => r.kind === "field" && r.text === "統計学");
    const next = rows.slice(i + 1).findIndex((r) => r.kind === "field");
    const courses = rows.slice(i + 1, next < 0 ? undefined : i + 1 + next).flatMap((r) => (r.kind === "course" ? [r.text] : []));
    expect(courses).toEqual(["記述統計", "多変量解析", "ベイズ統計"]);
  });
});

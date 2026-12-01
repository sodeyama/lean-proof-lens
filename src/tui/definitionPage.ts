/**
 * 定義のページ：一つの定義を、独立した読み物として見せる。
 * 紙の定義 → 噛み砕いた説明 → 例 → 反例 → Lean での名前と主張（#check）→ この定義を使っている教材。
 */
import { DEFINITIONS, type Definition } from "../core/definitions.ts";
import type { Lesson } from "../core/types.ts";
import { plain, wrapSegs, type Line } from "./lines.tsx";
import { C, inline } from "./panes.ts";

const defsCache = new WeakMap<Lesson, Definition[]>();

/** この教材で使う定義（Lean のコードかゴールに名前が出てくるもの）。教材ごとに覚えておく（教材ページを軽くする） */
export function definitionsForLesson(lesson: Lesson): Definition[] {
  let d = defsCache.get(lesson);
  if (!d) {
    d = DEFINITIONS.filter((x) => lessonsUsing(x, [lesson]).length > 0);
    defsCache.set(lesson, d);
  }
  return d;
}

/** この定義を使っている教材（Lean のコードかゴールに名前が出てくるもの） */
export function lessonsUsing(d: Definition, lessons: Lesson[]): number[] {
  const names = d.lean.filter((n) => /[A-Za-z]/.test(n));
  // 記号だけの名前（ᶜ ⊆ '' ⁻¹' ‖）はそのまま探す。≤ は多くの教材に出てくるので、半順序の目印にしない
  const symbols = d.lean.filter((n) => !/[A-Za-z]/.test(n) && n !== "≤");
  return lessons.flatMap((l, i) => {
    // 注釈（-- @step dist.ext の dist など）を定義の名前と取り違えないよう、Lean のコメントを除く
    const code = l.proof.source.replace(/\/-[\s\S]*?-\//g, "").replace(/--.*$/gm, "");
    const text = `${code}\n${l.steps.flatMap((s) => s.proof.goalsBefore.map((g) => g.pp)).join("\n")}`;
    const hit =
      names.some((n) => new RegExp(`(^|[^A-Za-z0-9_.])${n.replace(/\./g, "\\.")}(?![A-Za-z0-9_])`).test(text)) || symbols.some((n) => text.includes(n));
    return hit ? [i] : [];
  });
}

export function definitionPageLines(key: string, lessons: Lesson[], lookups: Record<string, string | undefined>, width: number): Line[] {
  const d = DEFINITIONS.find((x) => x.key === key);
  if (!d) return [plain("（定義が見つかりません）", { dim: true })];
  const out: Line[] = [];
  const head = (t: string) => {
    out.push([]);
    out.push(plain(`  ${t}`, { bold: true, color: C.accent }));
  };
  out.push([{ text: `定義：${d.title}`, bold: true, color: C.hl }, { text: "   Esc で閉じる・Tab で教材ページ", dim: true }]);
  head("紙の定義");
  out.push(...wrapSegs([{ text: "    " }, ...inline(d.paper, width - 6)], width, "    "));
  if (d.explain) {
    head("噛み砕くと");
    out.push(...wrapSegs([{ text: "    " }, ...inline(d.explain, width - 6)], width, "    "));
  }
  if (d.examples?.length) {
    head("例");
    for (const e of d.examples) out.push(...wrapSegs([{ text: "    ・" }, ...inline(e, width - 8)], width, "      "));
  }
  if (d.nonExamples?.length) {
    head("反例（この定義を満たさないもの）");
    for (const e of d.nonExamples) out.push(...wrapSegs([{ text: "    ・" }, ...inline(e, width - 8)], width, "      "));
  }
  const names = d.lean.filter((n) => /^[A-Z][A-Za-z.]+$/.test(n));
  head("Lean では");
  out.push(...wrapSegs([{ text: "    名前  " }, { text: d.lean.join("・"), color: "blue", bold: true }], width, "          "));
  for (const n of names.slice(0, 2)) {
    const look = lookups[n];
    out.push(...wrapSegs([{ text: "    " }, { text: look ?? `${n}：Lean に問い合わせています…`, dim: look === undefined }], width, "      "));
  }
  const using = lessonsUsing(d, lessons);
  head(`この定義を使っている教材（${using.length} 本。クリックか、教材ページから開く）`);
  if (using.length === 0) out.push(plain("    （まだありません）", { dim: true }));
  for (const i of using.slice(0, 12)) out.push([{ text: "    → ", color: "green", action: `open:${i}` }, { text: lessons[i]!.content.title, color: "green" }]);
  return out;
}

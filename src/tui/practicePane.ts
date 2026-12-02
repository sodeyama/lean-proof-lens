/**
 * 「自分で書く」の画面（Lean の列に出す）。
 * 学習者の行・カーソル・エラーの行、カーソルの行の時点の状態（Lean の出力）、Lean のメッセージと固定の日本語の説明を並べる。
 */
import type { EditorState } from "../core/editor.ts";
import { goalsAtLine, matchReferenceStep, type PracticeResult, type PracticeTemplate } from "../core/practice.ts";
import type { Goal, Lesson } from "../core/types.ts";
import { pageOf } from "../core/lesson.ts";
import { clipLine, plain, wrapSegs, type Line, type Seg } from "./lines.tsx";
import { leanSegs } from "./stage.ts";
import { getLang, tr } from "../core/i18n.ts";
import stringWidth from "string-width";

export interface PracticeView {
  template: PracticeTemplate;
  editor: EditorState;
  result: PracticeResult | null;
  /** いま検査中か */
  checking: boolean;
  /** 検査そのものの失敗（Lean が動かない等） */
  error: string | null;
  /** 結果が今の文と合っているか（打った後、検査がまだなら false） */
  fresh: boolean;
}

export interface LeanStatusView {
  state: "idle" | "starting" | "ready" | "failed";
  message: string;
  since: number;
}

function goalBlock(goals: Goal[], width: number): Line[] {
  const lines: Line[] = [];
  goals.forEach((g, i) => {
    if (goals.length > 1 || g.case) lines.push(plain(tr(`  ゴール ${i + 1}/${goals.length}`, `  Goal ${i + 1}/${goals.length}`) + (g.case ? `  case ${g.case}` : ""), { dim: true }));
    for (const h of g.hyps) lines.push(...wrapSegs([{ text: "  " }, { text: h.name, bold: true, dim: h.inaccessible }, { text: " : " }, { text: h.type }], width, "      "));
    lines.push(...wrapSegs([{ text: "  ⊢ ", color: "yellow", bold: true }, { text: g.target, bold: true }], width, "    "));
  });
  return lines;
}

export function practiceLines(lesson: Lesson, p: PracticeView, lean: LeanStatusView, editing: boolean, width: number, height: number, now = Date.now()): Line[] {
  const lines: Line[] = [];
  const title = tr(`─ 自分で書く：${p.template.title} `, `─ Write it yourself: ${p.template.title} `);
  const fill = getLang() === "en" ? width - stringWidth(title) : width - p.template.title.length * 2 - 12;
  lines.push([{ text: title, bold: true, color: "cyan" }, { text: "─".repeat(Math.max(0, fill)), dim: true }]);

  // Lean の状態と判定
  const r = p.result;
  let status: Seg;
  const secs = Math.round((now - lean.since) / 1000);
  if (lean.state === "starting") status = { text: tr(`Lean を準備中（Mathlib の読み込み ${secs} 秒）… 書き始めてかまいません`, `Starting Lean (loading Mathlib, ${secs}s)… you can start writing`), color: "yellow" };
  else if (lean.state === "failed") status = { text: tr(`Lean が使えません：${lean.message}`, `Lean is unavailable: ${lean.message}`), color: "red" };
  else if (p.error) status = { text: tr(`検査できませんでした：${p.error}`, `Could not check: ${p.error}`), color: "red" };
  else if (p.checking || (!p.fresh && lean.state === "ready")) status = { text: tr("Lean で検査中…", "Checking in Lean…"), color: "yellow" };
  else if (!r) status = { text: tr("書くと Lean がすぐ検査します", "Lean checks as you write"), dim: true };
  else if (r.status === "solved") {
    const ax = r.axioms.join(", ");
    status = { text: tr(`✓ Lean が受理しました。証明できています（公理: ${ax || "なし"}）`, `✓ Lean accepted it. The proof is complete (axioms: ${ax || "none"})`), color: "green", bold: true };
  } else if (r.status === "empty") status = { text: tr("ゴール（⊢ の右）を見て、最初の一手を書いてみましょう", "Look at the goal (right of ⊢) and write the first step"), dim: true };
  else if (r.status === "incomplete") status = { text: tr("△ ここまでは通っています。まだゴールが残っています", "△ Good so far. Some goals remain"), color: "yellow", bold: true };
  else {
    const n = r.messages.filter((m) => m.severity === "error" && !/^unsolved goals/.test(m.text)).length;
    status = { text: tr(`✗ エラー ${n} 件`, `✗ ${n} error${n === 1 ? "" : "s"}`), color: "red", bold: true };
  }
  lines.push(...wrapSegs([status], width, "  "));

  // 主張（触らない部分）
  const stmt = p.template.prefix.split("\n");
  const from = stmt.findIndex((l) => /^\s*(example|theorem|lemma)\b/.test(l));
  for (const l of stmt.slice(from < 0 ? -1 : from)) lines.push(clipLine([{ text: "     " }, { text: l, dim: true }], width));

  // 学習者の行
  const errLines = new Map<number, string>();
  for (const m of r?.messages ?? []) if (m.severity === "error" && !errLines.has(m.line)) errLines.set(m.line, m.text);
  const e = p.editor;
  e.lines.forEach((text, i) => {
    const cur = i === e.row;
    const err = p.fresh && errLines.has(i) && !/^unsolved goals/.test(errLines.get(i)!);
    const gutter: Seg = { text: `${err ? "✗" : cur ? "›" : " "}${String(i + 1).padStart(3)} `, color: err ? "red" : cur ? "cyan" : undefined, dim: !err && !cur };
    if (cur && editing) {
      const cs = [...text];
      const before = cs.slice(0, e.col).join("");
      const at = cs[e.col] ?? " ";
      const after = cs.slice(e.col + 1).join("");
      lines.push(clipLine([gutter, { text: before }, { text: at, inverse: true }, { text: after }], width));
    } else {
      lines.push(clipLine([gutter, ...leanSegs(text, cur ? "current" : "done")], width));
    }
  });

  // カーソルの行の時点の状態
  const rest: Line[] = [[]];
  if (r) {
    const at = goalsAtLine(r, e.row);
    rest.push([{ text: tr(`─ ${at ? `${at.fromLine + 1} 行目の後` : "はじめ"}の状態（Lean の出力）`, `─ State ${at ? `after line ${at.fromLine + 1}` : "at the start"} (Lean output)`), bold: true, color: "cyan" }]);
    if (at && at.goals.length === 0) rest.push(plain(tr("  ゴールなし（この枝は閉じた）", "  No goals (this branch is closed)"), { color: "green" }));
    else if (at) rest.push(...goalBlock(at.goals, width));
    else rest.push(plain(tr("  （まだ状態が分かる行がありません。最初の一手を書くと出ます）", "  (No state yet. It appears once you write the first step)"), { dim: true }));
    const g0 = at?.goals[0];
    const ref = g0 ? matchReferenceStep(lesson, p.template.partId, g0) : null;
    if (ref) {
      const k = pageOf(lesson, ref.index).inPage + 1;
      rest.push(
        ...wrapSegs(
          [
            { text: tr("  教材と同じ状態：", "  Same state as the lesson: "), color: "blue", bold: true },
            { text: tr(`手 ${k}「${ref.content.title}」の前と同じです（固定の照合。AI ではない）`, `as before step ${k} "${ref.content.title}" (fixed match, not AI)`) },
          ],
          width,
          "    ",
        ),
      );
    }
    // メッセージ
    const msgs = r.messages.filter((m) => m.severity !== "information");
    if (msgs.length > 0) {
      rest.push([{ text: tr("─ Lean のメッセージ", "─ Lean messages"), bold: true, color: "cyan" }]);
      for (const m of msgs.slice(0, 4)) {
        const mark = m.severity === "error" ? "✗" : "△";
        rest.push(...wrapSegs([{ text: tr(`  ${mark} ${m.line + 1} 行目 `, `  ${mark} line ${m.line + 1} `), color: m.severity === "error" ? "red" : "yellow", bold: true }, { text: m.ja ?? m.text.split("\n")[0]! }], width, "      "));
        if (m.ja) rest.push(...wrapSegs([{ text: `      Lean: ${m.text.split("\n")[0]}`, dim: true }], width, "      "));
      }
    }
  }
  rest.push([]);
  rest.push(
    ...wrapSegs(
      [
        {
          text: editing
            ? tr("Ctrl+T チューターに見てもらう · Ctrl+S すぐ検査 · \\in→∈ \\and→∧ \\<→⟨ \\.→· · Esc 質問欄へ", "Ctrl+T ask the tutor · Ctrl+S check now · \\in→∈ \\and→∧ \\<→⟨ \\.→· · Esc to the question box")
            : tr("Ctrl+W で書き続ける · Esc（入力が空のとき）で書くのをやめる · Ctrl+T 見てもらう", "Ctrl+W keep writing · Esc (empty input) stop writing · Ctrl+T ask the tutor"),
          dim: true,
        },
      ],
      width,
      "  ",
    ),
  );
  // はみ出すときは、エディタの行を優先して状態を切る
  const room = height - lines.length;
  return room >= rest.length ? [...lines, ...rest] : [...lines, ...rest.slice(0, Math.max(0, room))];
}

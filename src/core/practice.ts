/**
 * 練習：学習者が自分で Lean を書き、Lean に検査させ、結果を読み解く（Web と共用。Node に依存しない）。
 *
 * - 雛形：教材の定理の主張だけを残し（名前は example に替える）、証明の中身を学習者が書く。
 * - 検査結果：Lean の出力（エラー・各タクティクの後の状態）を、学習者が書いた行に対応させる。
 * - 日本語の説明：よくあるエラーを、固定の文（AI ではない）で言い換える。
 * - 教材との照合：学習者のゴールが教材のどの手の前の状態と同じかを探し、その手の固定ヒントを出す。
 */
import type { RawExtraction } from "./proofData.ts";
import type { TutorAttempt } from "./tutor.ts";
import { tr } from "./i18n.ts";
import type { Goal, JoinedStep, Lesson, LessonPart } from "./types.ts";

export interface PracticeTemplate {
  lessonId: string;
  partId: string;
  title: string;
  /** 学習者が触らない前半（import・open・variable・定理の主張 `… := by`） */
  prefix: string;
  /** 学習者が書く部分の初期値 */
  initialBody: string;
}

/** 教材の部分（定理）から練習の雛形を作る */
export function practiceTemplate(lesson: Lesson, part: LessonPart): PracticeTemplate {
  const src = lesson.proof.source.split("\n");
  const partSteps = lesson.steps.filter((s) => s.part.id === part.id);
  const decl = lesson.proof.declarations.find((d) => d.name === part.decl);
  const isHead = (n: number) => /^\s*(theorem|lemma|example)\b/.test(src[n - 1] ?? "");
  let head: number;
  if (decl?.range) {
    // 宣言の範囲は doc コメントから始まることがあるので、前へ探す
    head = decl.range.start.line;
    while (head < src.length && !isHead(head)) head++;
  } else {
    // 範囲が無ければ（example）、最初の手から後ろへ探す
    head = Math.min(...partSteps.map((s) => s.proof.range.start.line));
    while (head > 1 && !isHead(head)) head--;
  }
  let tail = head;
  while (tail <= src.length && !/:=\s*by\s*$/.test(src[tail - 1] ?? "")) tail++;
  const statement = src
    .slice(head - 1, tail)
    .join("\n")
    .replace(/^(\s*)(theorem|lemma)\s+\S+/, "$1example");
  // 宣言より前の open と variable（namespace は使わない。example なので名前がぶつからない）
  const preamble = src.slice(0, head - 1).filter((l) => /^\s*(open|variable)\b/.test(l));
  const prefix = ["import Mathlib", "", ...preamble, "", statement].join("\n");
  return {
    lessonId: lesson.content.id,
    partId: part.id,
    title: part.title,
    prefix,
    initialBody: "  ",
  };
}

export function practiceSource(t: PracticeTemplate, body: string): string {
  return `${t.prefix}\n${body}\n`;
}

/** 前半の行数（学習者の 1 行目は、ファイルの prefixLines + 1 行目） */
export function prefixLineCount(t: PracticeTemplate): number {
  return t.prefix.split("\n").length;
}

// ---------------------------------------------------------------------------
// 検査結果

export interface PracticeMessage {
  severity: "error" | "warning" | "information";
  /** 学習者の行（0 始まり）。前半で起きたものは、最後の行に寄せる */
  line: number;
  col: number;
  text: string;
  /** 固定の日本語の説明（AI ではない） */
  ja: string | null;
}

export interface PracticeResult {
  status: "solved" | "error" | "incomplete" | "empty";
  messages: PracticeMessage[];
  /** 学習者の各行の、その行で終わる最後のタクティクの後の状態（その行にタクティクが無ければ undefined） */
  goalsAfterLine: (Goal[] | undefined)[];
  /** 使った公理（solved のとき） */
  axioms: string[];
  /** 想定外の公理や sorry */
  problems: string[];
}

const CONTAINER_KINDS = new Set([
  "Lean.Parser.Term.byTactic", "Lean.Parser.Tactic.tacticSeq", "Lean.Parser.Tactic.tacticSeq1Indented",
  "Lean.Parser.Tactic.tacticSeqBracketed", "Lean.cdot", "Lean.cdotTk", "null", "ident",
]);

/** [Lean のメッセージ, 日本語の説明, 英語の説明]（どちらを出すかは表示のときに選ぶ） */
const EXPLANATIONS: [RegExp, string, string][] = [
  [/^unsolved goals/i, "まだ示していないゴールが残っています。下の「いまの状態」の ⊢ の右を、次の一手で示してください。", "Some goals are still open. Prove the right of ⊢ in the current state below with the next step."],
  [/^no goals/i, "ゴールはもう全部閉じています。この行は要りません（前の行までで証明が終わっています）。", "All goals are already closed. This line is not needed (the proof ended on an earlier line)."],
  [/^unknown identifier [`'‘]([^`'’]+)[`'’]/i, "「$1」という名前が見つかりません。仮定の名前（いまの状態の : の左）か、定理の名前を確かめてください。", "No name \"$1\" was found. Check the hypothesis names (left of : in the current state) or the theorem name."],
  [/^unknown constant [`'‘]([^`'’]+)[`'’]/i, "「$1」という定理・定義はありません。名前を確かめてください。", "There is no theorem or definition named \"$1\". Check the name."],
  [/^type mismatch/i, "形が合いません。示すべき命題（⊢ の右）と、渡したものの命題を見比べてください。", "The shapes do not match. Compare the proposition to prove (right of ⊢) with the one you gave."],
  [/^application type mismatch/i, "関数に渡した引数の形が合いません。何を渡すべきかを、関数の型で確かめてください。", "An argument has the wrong shape for the function. Check the function's type to see what it expects."],
  [/^unexpected token|^expected/i, "書き方の誤りです。字下げ（空白 2 つずつ）・括弧・記号（⟨ ⟩、·）を確かめてください。", "Syntax error. Check the indentation (2 spaces per level), brackets and symbols (⟨ ⟩, ·)."],
  [/^simp made no progress/i, "simp では何も変わりませんでした。使う補題を [ ] に名指しするか、別の手を考えてください。", "simp changed nothing. Name the lemmas to use in [ ], or try another step."],
  [/linarith failed/, "linarith では示せませんでした。必要な不等式が仮定にそろっているか確かめてください。", "linarith could not prove it. Check that the needed inequalities are among the hypotheses."],
  [/^The rfl tactic failed|^tactic 'rfl' failed|Not a definitional equality/, "両辺が「定義どおりに同じ」ではないので rfl では閉じません。", "The two sides are not equal by definition, so rfl cannot close the goal."],
  [/^failed to synthesize/i, "必要な型クラスのインスタンスが見つかりません。型（α など）に付けた条件を確かめてください。", "A required type class instance was not found. Check the conditions on the types (such as α)."],
  [/^invalid field (?:notation )?[`'‘]([^`'’]+)[`'’]/i, "「.$1」は使えません。その仮定の形（∧ なら .1 .2、↔ なら .mp .mpr）を確かめてください。", "\".$1\" cannot be used here. Check the shape of the hypothesis (.1 .2 for ∧, .mp .mpr for ↔)."],
  [/^function expected/i, "関数ではないものに引数を渡しています。仮定の形を確かめてください。", "Arguments are passed to something that is not a function. Check the shape of the hypothesis."],
  [/^declaration uses 'sorry'/, "sorry（未完成の印）が残っています。", "A sorry (placeholder for unfinished work) remains."],
  [/^The rintro tactic failed|^rcases tactic failed|^rintro/, "分解のパターンが仮定の形と合いません。∧ は ⟨h1, h2⟩、∨ は (h1 | h2) です。", "The pattern does not match the hypothesis. Use ⟨h1, h2⟩ for ∧ and (h1 | h2) for ∨."],
  [/^Case tag .* not found|^ambiguous/, "名前の指し方があいまいか、見つかりません。", "The name is ambiguous or was not found."],
  [/^exact\?|^apply\?/, "（探索の結果）", "(search result)"],
];

export function explainLeanMessage(text: string): string | null {
  const first = text.split("\n")[0] ?? "";
  for (const [re, ja, en] of EXPLANATIONS) {
    const m = re.exec(first);
    if (m) return tr(ja, en).replace(/\$(\d)/g, (_, i: string) => m[Number(i)] ?? "");
  }
  return null;
}

const STANDARD = new Set(["propext", "Classical.choice", "Quot.sound"]);

/** 検査の生の結果を、学習者の行に対応させて読み解く */
export function readPractice(t: PracticeTemplate, body: string, raw: RawExtraction): PracticeResult {
  const offset = prefixLineCount(t);
  const bodyLines = body.split("\n");
  const last = Math.max(0, bodyLines.length - 1);
  const toBody = (fileLine: number) => Math.min(last, Math.max(0, fileLine - offset - 1));
  const messages: PracticeMessage[] = raw.messages.map((m) => {
    const inBody = m.pos.line > offset;
    // 「unsolved goals」は主張の := by の位置に出るので、最後の行に寄せる
    const line = inBody ? toBody(m.pos.line) : lastNonEmpty(bodyLines);
    return { severity: m.severity, line, col: inBody ? m.pos.col : 0, text: m.text, ja: explainLeanMessage(m.text) };
  });
  const goalsAfterLine: (Goal[] | undefined)[] = bodyLines.map(() => undefined);
  // 行ごとに、その行で終わるタクティクのうち最後に終わるもの（入れ物は除く）
  const ends = new Map<number, { col: number; goals: Goal[] }>();
  for (const tac of raw.tactics) {
    if (CONTAINER_KINDS.has(tac.kind) || tac.end.line <= offset) continue;
    const l = toBody(tac.end.line);
    const prev = ends.get(l);
    if (!prev || tac.end.col >= prev.col) ends.set(l, { col: tac.end.col, goals: tac.goalsAfter });
  }
  // エラーの出た行は、Lean がその場でゴールを閉じたことにするので「後の状態」を出さない（手前の行の状態を見せる）
  const errorLines = new Set(messages.filter((m) => m.severity === "error" && !/^unsolved goals/i.test(m.text) && m.line >= 0).map((m) => m.line));
  for (const [l, v] of ends) if (!errorLines.has(l)) goalsAfterLine[l] = v.goals;
  const hasError = messages.some((m) => m.severity === "error");
  const usesSorry = messages.some((m) => /declaration uses 'sorry'/.test(m.text));
  const axioms = [...new Set(raw.declarations.flatMap((d) => d.axioms))];
  const problems = [
    ...(usesSorry ? [tr("sorry が残っている", "sorry remains")] : []),
    ...axioms.filter((a) => !STANDARD.has(a) && a !== "sorryAx").map((a) => tr(`標準外の公理 ${a} を使っている`, `uses the non-standard axiom ${a}`)),
  ];
  const empty = bodyLines.every((l) => l.trim() === "");
  const status: PracticeResult["status"] = empty
    ? "empty"
    : hasError
      ? messages.some((m) => m.severity === "error" && !/^unsolved goals/i.test(m.text))
        ? "error"
        : "incomplete"
      : problems.length > 0
        ? "incomplete"
        : "solved";
  return { status, messages, goalsAfterLine, axioms: axioms.filter((a) => a !== "sorryAx"), problems };
}

function lastNonEmpty(lines: string[]): number {
  for (let i = lines.length - 1; i >= 0; i--) if (lines[i]!.trim() !== "") return i;
  return 0;
}

/** カーソルの行の時点の状態：その行かそれより上で、最後に状態が分かる行の後の状態 */
export function goalsAtLine(result: PracticeResult, line: number): { goals: Goal[]; fromLine: number } | null {
  for (let l = Math.min(line, result.goalsAfterLine.length - 1); l >= 0; l--) {
    const g = result.goalsAfterLine[l];
    if (g) return { goals: g, fromLine: l };
  }
  return null;
}

// ---------------------------------------------------------------------------
// 教材との照合

/** 表記の違い（¬x ∈ A と x ∉ A など、読み込んだ Mathlib の範囲で変わる）をそろえる */
function norm(s: string): string {
  return s
    .replace(/\s+/g, " ")
    .replace(/¬\s*([^\s()¬]+) ∈ /g, "$1 ∉ ")
    .replace(/¬\s*([^\s()¬]+) = /g, "$1 ≠ ")
    .trim();
}

/** 学習者のゴールと同じ「前の状態」を持つ教材の手を探す（ゴールの命題で比べる） */
export function matchReferenceStep(lesson: Lesson, partId: string, goal: Goal): JoinedStep | null {
  const target = norm(goal.target);
  return (
    lesson.steps.find((s) => s.part.id === partId && s.proof.goalsBefore.some((g) => norm(g.target) === target)) ?? null
  );
}

// ---------------------------------------------------------------------------
// チューターに見てもらうための材料（固定の講評つき）

export function buildAttempt(lesson: Lesson, t: PracticeTemplate, body: string, result: PracticeResult, cursorRow: number): TutorAttempt {
  const lines = body.split("\n");
  const code = lines.map((l, i) => `${String(i + 1).padStart(3)}| ${l}`).join("\n");
  const at = goalsAtLine(result, cursorRow);
  const goals = at?.goals ?? [];
  const matched = goals[0] ? matchReferenceStep(lesson, t.partId, goals[0]) : null;
  const firstError = result.messages.find((m) => m.severity === "error");
  let answer: string;
  const classical = result.axioms.includes("Classical.choice");
  if (result.status === "solved") answer = tr(`Lean が受理しました。証明できています${classical ? "（排中律などの古典論理を使っています）" : ""}。`, `Lean accepted it. The proof is complete${classical ? " (it uses classical logic such as the excluded middle)" : ""}.`);
  else if (result.status === "empty") answer = tr("まだ何も書いていません。まず、ゴール（⊢ の右）が何の形かを見てください。", "Nothing written yet. First look at the shape of the goal (right of ⊢).");
  else if (firstError && !/^unsolved goals/.test(firstError.text)) answer = tr(`${firstError.line + 1} 行目で Lean がエラーを出しています。`, `Lean reports an error on line ${firstError.line + 1}.`);
  else answer = tr("ここまでは Lean が受理していますが、まだ示していないゴールが残っています。", "Lean accepts it so far, but some goals are still open.");
  const reason = firstError ? (firstError.ja ?? firstError.text.split("\n")[0]!) : result.problems[0] ?? null;
  const hint = matched
    ? tr(`いまの状態は、教材の手「${matched.content.title}」の前の状態と同じです。${matched.content.hints[0] ?? ""}`, `The current state matches the state before the lesson step "${matched.content.title}". ${matched.content.hints[0] ?? ""}`.trimEnd())
    : !at && result.status !== "solved"
      ? tr("カーソルを、状態を知りたい行に動かしてください。", "Move the cursor to the line whose state you want to see.")
      : at && goals.length === 0 && result.status === "error"
        ? tr(`${at.fromLine + 1} 行目までで証明が終わっています。その後の行を消してみましょう。`, `The proof is already finished by line ${at.fromLine + 1}. Try deleting the lines after it.`)
        : null;
  return {
    statement: t.prefix.split("\n").filter((l) => /^\s*(example|theorem|lemma)\b|^\s{4}/.test(l)).join(" ").trim(),
    code,
    status: result.status,
    messages: result.messages.map((m) => `${m.line + 1} 行目 ${m.severity}: ${m.text.split("\n").slice(0, 6).join(" / ")}`),
    goals: goals.map((g) => g.pp).join("\n---\n"),
    matchedStepId: matched?.stepId ?? null,
    fixedFeedback: { answer, reason, hint },
  };
}

/**
 * チューターへの依頼と返答（表示・実行環境に依存しない部分）。
 *
 * 依頼に入れるのは：教材 ID、選択中の stepId、Lean が出した前後の状態、該当コード、教材の説明、質問。
 * 返答は「読み方・理由・ヒント」から必要なものだけ。返答に Lean コードが含まれても、
 * それは「提案」であり、Lean で検証するまで証明済みとは扱わない。
 */
import { tr } from "./i18n.ts";
import { validateCommand, type Command } from "./commands.ts";
import { findStep } from "./lesson.ts";
import { fixedTour, parseTour, TOUR_SCHEMA, type Tour } from "./tour.ts";
import { inlineToPlain } from "./tex.ts";
import type { JoinedStep, Lesson } from "./types.ts";

export type TutorMode = "hint" | "explain" | "free" | "review" | "check";

/** 学習者が自分で書いた Lean と、Lean の検査結果（review のとき） */
export interface TutorAttempt {
  /** 定理の主張（学習者は触らない） */
  statement: string;
  /** 学習者が書いた部分（行番号付き） */
  code: string;
  status: "solved" | "error" | "incomplete" | "empty";
  /** Lean のメッセージ（行は学習者の行番号） */
  messages: string[];
  /** カーソルの行の時点の状態（Lean の出力） */
  goals: string;
  /** 同じ状態の教材の手（あれば） */
  matchedStepId: string | null;
  /** AI を使わない返答（固定ヒントのチューターはこれを返す。AI にも参考として渡す） */
  fixedFeedback: { answer: string; reason: string | null; hint: string | null };
}

export interface TutorRequest {
  requestId: string;
  lessonId: string;
  lessonTitle: string;
  stepId: string;
  stepIndex: number;
  stepTitle: string;
  statement: { ja: string; tex: string };
  leanVersion: string;
  mathlibRev: string | null;
  /** 教材の Lean ビルドが検証を通っているか */
  verified: boolean;
  /** 該当範囲のコード（行番号付き） */
  code: string;
  /** 宣言全体のコード（行番号付き。前後の文脈） */
  declCode: string;
  goalsBefore: string[];
  goalsAfter: string[];
  explanation: { text: string; changed: string; why: string; syntax: string };
  outline: { stepId: string; title: string }[];
  question: string;
  mode: TutorMode;
  /** 同じ教材での直前のやり取り（最大 4 件、短く） */
  recent: { q: string; a: string }[];
  /** 学習者が自分で書いた Lean（練習のとき） */
  attempt?: TutorAttempt;
  /** 確認の質問への学習者の答え（mode: check） */
  checkAnswer?: { question: string; answer: string };
}

export interface GeneratedLean {
  code: string;
  purpose: string;
  /** -- @step の印ごとの短い説明（AI の説明で、未検証） */
  stepNotes: { stepId: string; tex: string; note: string }[];
}

export interface TutorReply {
  answer: string;
  reading: string | null;
  reason: string | null;
  hint: string | null;
  /** 根拠にした手（教材に実在する stepId だけ残す） */
  refs: string[];
  /** 補助の数式（TeX）。教材の検証とは無関係 */
  tex: string[];
  lean: GeneratedLean | null;
  /** 画面操作の提案（自動では実行しない。allowlist で検査済み） */
  suggest: Command | null;
  /** 解説の道のり（段ごとに真ん中のペインを切り替えて見せる） */
  tour?: Tour | null;
  /** 確認の質問（学習者が自分の言葉で説明するための問い。1 つだけ） */
  check?: string | null;
}

export interface TutorProviderInfo {
  id: string;
  label: string;
  /** 外部に文面を送るか（送るなら UI に明記する） */
  external: boolean;
  /** 送り先の説明 */
  destination: string;
  /** AI か（固定ヒントは AI と表示しない） */
  isAI: boolean;
}

export interface TutorProvider extends TutorProviderInfo {
  ask(req: TutorRequest, signal?: AbortSignal): Promise<TutorReply>;
  /** 決まった形（JSON スキーマ）で答えてもらう（教材づくりなど）。AI でなければ無い */
  generate?(system: string, prompt: string, schema: object, signal?: AbortSignal): Promise<unknown>;
}

export const REPLY_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["answer", "reading", "reason", "hint", "refs", "tex", "lean", "suggest", "tour", "check"],
  properties: {
    answer: { type: "string", description: "学習者への短い返答（学習者の言語で、1〜3 文。詳しい説明は tour の段に分ける）" },
    tour: TOUR_SCHEMA,
    check: { type: ["string", "null"], description: "最後に学習者へ返す確認の質問を 1 つ（自分の言葉で説明させる問い。答えを含めない）。mode が check のときは null" },
    reading: { type: ["string", "null"], description: "Lean の文法としての読み方。不要なら null" },
    reason: { type: ["string", "null"], description: "数学としてなぜ正当か。不要なら null" },
    hint: { type: ["string", "null"], description: "次に考えるためのヒント。不要なら null" },
    refs: { type: "array", items: { type: "string" }, description: "根拠にした stepId" },
    tex: { type: "array", items: { type: "string" }, description: "理解を助ける数式（TeX、$ なし）。0〜3 個" },
    lean: {
      type: ["object", "null"],
      additionalProperties: false,
      required: ["code", "purpose", "stepNotes"],
      properties: {
        code: { type: "string" },
        purpose: { type: "string" },
        stepNotes: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            required: ["stepId", "tex", "note"],
            properties: { stepId: { type: "string" }, tex: { type: "string" }, note: { type: "string" } },
          },
        },
      },
    },
    suggest: {
      type: ["object", "null"],
      additionalProperties: false,
      required: ["name", "stepId"],
      properties: {
        name: { type: "string", enum: ["go_to_step", "highlight_diagram"] },
        stepId: { type: ["string", "null"] },
      },
    },
  },
} as const;

function numbered(source: string, from: number, to: number): string {
  const lines = source.split("\n");
  const out: string[] = [];
  for (let l = Math.max(1, from); l <= Math.min(lines.length, to); l++) out.push(`${String(l).padStart(3)}| ${lines[l - 1]}`);
  return out.join("\n");
}

export function detectMode(question: string, explicit?: TutorMode): TutorMode {
  if (explicit) return explicit;
  if (/ヒント|答えは言わ|答えを言わ|答えなし|自分で考え/u.test(question)) return "hint";
  if (/説明|読み|意味|何を(証明|して)/u.test(question)) return "explain";
  return "free";
}

export function buildTutorRequest(
  lesson: Lesson,
  step: JoinedStep,
  question: string,
  opts: { requestId: string; mode?: TutorMode; recent?: { q: string; a: string }[]; attempt?: TutorAttempt; checkAnswer?: { question: string; answer: string } },
): TutorRequest {
  const src = lesson.proof.source;
  const r = step.proof.range;
  const decl = lesson.proof.declarations.find((d) => d.name === step.proof.decl);
  const declRange = decl?.range ?? lesson.steps.filter((s) => s.proof.decl === step.proof.decl).reduce(
    (acc, s) => ({ start: { line: Math.min(acc.start.line, s.proof.range.start.line), col: 0 }, end: { line: Math.max(acc.end.line, s.proof.range.end.line), col: 0 } }),
    r,
  );
  return {
    requestId: opts.requestId,
    lessonId: lesson.content.id,
    lessonTitle: lesson.content.title,
    stepId: step.stepId,
    stepIndex: step.index,
    stepTitle: step.content.title,
    statement: step.part.statement,
    leanVersion: lesson.proof.leanVersion,
    mathlibRev: lesson.proof.mathlibRev,
    verified: lesson.proof.report.verified,
    code: numbered(src, r.start.line, r.end.line),
    declCode: numbered(src, declRange.start.line, declRange.end.line),
    goalsBefore: step.proof.goalsBefore.map((g) => g.pp),
    goalsAfter: step.proof.goalsAfter.map((g) => g.pp),
    explanation: {
      text: inlineToPlain(step.content.text),
      changed: step.content.changed,
      why: step.content.why,
      syntax: step.content.syntax,
    },
    outline: lesson.steps.map((s) => ({ stepId: s.stepId, title: s.content.title })),
    question,
    mode: opts.checkAnswer ? "check" : opts.attempt && opts.mode === "review" ? "review" : detectMode(question, opts.mode),
    recent: (opts.recent ?? []).slice(-4),
    ...(opts.attempt ? { attempt: opts.attempt } : {}),
    ...(opts.checkAnswer ? { checkAnswer: opts.checkAnswer } : {}),
  };
}

export const TUTOR_SYSTEM_PROMPT = `あなたは、紙の数学は読めるが Lean 4 には不慣れな学習者のためのチューターです。
目標は、学習者が「この Lean の一手は、紙の証明で何をしているか」を自分の言葉で説明できるようになることです。

守ること:
- 学習者が使う言語（日本語か英語。教材が英語版なら英語）で、短く答える。Lean のコードと数式の原表記は変えない。
- 与えられた「Lean が出した前後の状態」を事実として扱い、それと自分の説明を区別する。状態を作り変えない。
- 最初から答えを全部言わない。mode が hint なら、答えや完成したコードを出さずにヒントだけを出す。
- 選択中の一手（stepId）について答える。他の一手に触れるときは refs にその stepId を入れる。
- 図は直観であり証明ではない。TeX は形式検証されていない。
- 理解を助けるなら、補助の数式を tex に（$ なし、0〜3 個）、小さな Lean の例を lean に入れてよい。
  lean.code は単体でコンパイルできる完全なファイル（import Mathlib.… から始め、theorem か example を含む）。
  各手の前の行に "-- @step g1" のような印を付け、stepNotes に印ごとの短い説明と数式を書く。
  sorry・admit・axiom・#eval・set_option・IO は使わない。lean は検証前の提案として扱われる。
- 画面を動かしたほうがよいと思えば suggest に go_to_step（stepId）を入れる。勝手には動かない。
- mode が review のときは、学習者が自分で書いた Lean を見る。
  answer：学習者のコードが紙の証明として何をしているかを、行番号を挙げて説明する（できているところは認める）。
  reason：Lean のメッセージ（与えたものが事実）を根拠に、誤りや足りないところを指摘する。Lean が受理していれば、そう言う。
  hint：直す方向を一つだけ。完成した証明のコードは出さない（学習者が明示的に求めても、まずヒント）。lean は null。
  教材の手と同じ状態なら、その stepId を refs に入れる。
- 説明は tour に 2〜6 段に分ける。学習者の画面の真ん中は段ごとに切り替わり、start_line〜end_line の行が光り、その下に explain と tex が出る。
  同じ行の別の部分を順に説明するときは、focus_text にその部分をコードからそのまま写す（そこだけ強く光る）。
  行番号は「宣言全体」に付けた番号（教材の Lean ファイルの行）を使う。review で学習者のコードを指すときは target を practice にして学習者の行番号を使う。
  前後の状態を見せたい段は goals を before / after に。各段の explain は 2〜4 文で、その段で見ている場所のことだけを書く。
  紙の証明として説明するときは省略しない（定義を開いた中身・場合分け・結論まで書き、「明らか」で済ませない）。
  answer は全体の要約（1〜3 文）にし、tour と同じ内容を長々と繰り返さない。reading・reason・hint も短く。
- 説明のあとに check（確認の質問）を 1 つだけ返す。学習者が「この一手は紙の証明で何をしているか」を自分の言葉で説明できるかを確かめる問いにし、答えは書かない。
- mode が check のときは、学習者が確認の質問に答えたところ。点数は付けず、合っている部分を認め、ずれや抜けを具体的に指摘し、
  必要なら tour でその場所を見せる。check は null。
- 返答は指定の JSON だけ。`;

export function buildTutorPrompt(req: TutorRequest): string {
  return [
    `# 教材`,
    `lessonId: ${req.lessonId}（${req.lessonTitle}）`,
    `定理: ${req.statement.ja}  TeX: ${req.statement.tex}`,
    `Lean ${req.leanVersion} / Mathlib ${req.mathlibRev ?? "?"}・教材のビルド検証: ${req.verified ? "通過" : "未通過"}`,
    ``,
    `# 手の一覧`,
    ...req.outline.map((o, i) => `${i + 1}. ${o.stepId}: ${o.title}${o.stepId === req.stepId ? "  ← 選択中" : ""}`),
    ``,
    `# 選択中の一手 ${req.stepId}（${req.stepIndex + 1} 番目）: ${req.stepTitle}`,
    `## 該当コード`,
    req.code,
    `## 宣言全体`,
    req.declCode,
    `## Lean が出した前の状態（確認済み）`,
    req.goalsBefore.join("\n---\n") || "(ゴールなし)",
    `## Lean が出した後の状態（確認済み）`,
    req.goalsAfter.join("\n---\n") || "(この枝のゴールは閉じた)",
    `## 教材の説明（人が書いたもの）`,
    `紙の証明: ${req.explanation.text}`,
    `何が変わったか: ${req.explanation.changed}`,
    `なぜ正当か: ${req.explanation.why}`,
    `文法: ${req.explanation.syntax}`,
    ...(req.recent.length > 0 ? [``, `# 直前のやり取り`, ...req.recent.map((r) => `Q: ${r.q}\nA: ${r.a}`)] : []),
    ...(req.attempt
      ? [
          ``,
          `# 学習者が自分で書いた Lean（いまの定理の証明。Lean の検査結果つき）`,
          `主張: ${req.attempt.statement}`,
          `## 学習者のコード（行番号は学習者の行）`,
          req.attempt.code || "(空)",
          `## Lean の判定: ${req.attempt.status === "solved" ? "受理（証明できた）" : req.attempt.status === "incomplete" ? "未完成（ゴールが残る・sorry）" : req.attempt.status === "empty" ? "まだ何も書いていない" : "エラー"}`,
          `## Lean のメッセージ（確認済み）`,
          req.attempt.messages.join("\n") || "(なし)",
          `## カーソルの行の時点の状態（Lean の出力）`,
          req.attempt.goals || "(なし)",
          `## 同じ状態の教材の手: ${req.attempt.matchedStepId ?? "なし"}`,
          `## 固定の説明（参考。AI ではない）`,
          [req.attempt.fixedFeedback.answer, req.attempt.fixedFeedback.reason, req.attempt.fixedFeedback.hint].filter(Boolean).join("\n"),
        ]
      : []),
    ...(req.checkAnswer ? [``, `# 確認の質問への学習者の答え`, `問い: ${req.checkAnswer.question}`, `答え: ${req.checkAnswer.answer}`] : []),
    ``,
    `# 質問（mode: ${req.mode}）`,
    req.question,
  ].join("\n");
}

function str(v: unknown): string | null {
  return typeof v === "string" && v.trim() !== "" ? v : null;
}

/** モデルの返答を検査する。知らない stepId と許可外の操作は捨てる */
export function parseTutorReply(raw: unknown, lesson: Lesson, ctx: { practiceLines?: number | null; practiceSource?: string } = {}): TutorReply {
  const r = (raw ?? {}) as Record<string, unknown>;
  const answer = str(r.answer);
  if (!answer) throw new Error("チューターの返答に answer がありません");
  const refs = Array.isArray(r.refs) ? r.refs.filter((x): x is string => typeof x === "string" && !!findStep(lesson, x)) : [];
  const tex = Array.isArray(r.tex) ? r.tex.filter((x): x is string => typeof x === "string").slice(0, 3) : [];
  let lean: GeneratedLean | null = null;
  const l = r.lean as Record<string, unknown> | null | undefined;
  if (l && typeof l === "object" && str(l.code)) {
    lean = {
      code: String(l.code),
      purpose: str(l.purpose) ?? "",
      stepNotes: Array.isArray(l.stepNotes)
        ? (l.stepNotes as Record<string, unknown>[])
            .filter((n) => n && typeof n.stepId === "string")
            .map((n) => ({ stepId: String(n.stepId), tex: String(n.tex ?? ""), note: String(n.note ?? "") }))
        : [],
    };
  }
  let suggest: Command | null = null;
  if (r.suggest && typeof r.suggest === "object") {
    const s = r.suggest as Record<string, unknown>;
    const v = validateCommand(
      s.name === "go_to_step" ? { name: s.name, stepId: s.stepId } : { name: s.name, regionId: s.stepId ?? undefined },
      lesson,
    );
    if (v.ok) suggest = v.command;
  }
  const tour = parseTour(r.tour, {
    lessonLines: lesson.proof.source.split("\n").length,
    practiceLines: ctx.practiceLines ?? null,
    lessonSource: lesson.proof.source,
    practiceSource: ctx.practiceSource,
  });
  return { answer, reading: str(r.reading), reason: str(r.reason), hint: str(r.hint), refs, tex, lean, suggest, tour, check: str(r.check) };
}

// ---------------------------------------------------------------------------
// 固定ヒント（AI ではない。キーなし・オフラインでも使える）

export const FIXED_HINT_PROVIDER_INFO: TutorProviderInfo = {
  id: "fixed",
  get label() {
    return tr("固定ヒント（AI ではない）", "Fixed hints (not AI)");
  },
  external: false,
  get destination() {
    return tr("送信しない（教材に書いたヒントを表示するだけ）", "Nothing is sent (shows the hints written in the lesson)");
  },
  isAI: false,
};

export function fixedHintReply(lesson: Lesson, stepId: string, mode: TutorMode, nth = 0): TutorReply {
  const step = findStep(lesson, stepId);
  if (!step) throw new Error(`そのステップはありません: ${stepId}`);
  const hints = step.content.hints;
  const hint = hints.length > 0 ? hints[nth % hints.length]! : null;
  if (mode === "check") {
    return {
      answer: "答えてくれてありがとう。固定ヒント（AI ではない）なので採点はしません。教材の説明と見比べてください。",
      reading: null,
      reason: `何が変わったか：${step.content.changed}`,
      hint: `なぜ正当か：${step.content.why}`,
      refs: [stepId], tex: [], lean: null, suggest: null, check: null,
    };
  }
  if (mode === "hint") {
    return { answer: hint ?? "この一手には固定ヒントがありません。", reading: null, reason: null, hint: null, refs: [stepId], tex: [], lean: null, suggest: null };
  }
  const check = `この一手（${step.content.title}）で、ゴール（⊢ の右）はどう変わりましたか？ 紙の証明の言葉で説明してみてください。`;
  if (mode === "explain") {
    // 説明は段に分けて、真ん中のペインで見せる（本文は要約だけ）
    return { answer: `この一手（${step.content.title}）を ${fixedTour(step).steps.length} 段で説明します。左のステージを見てください（→ で次の段）。`, reading: null, reason: null, hint, refs: [stepId], tex: [], lean: null, suggest: null, tour: fixedTour(step), check };
  }
  return {
    answer: inlineToPlain(step.content.text),
    reading: step.content.syntax,
    reason: step.content.why,
    hint,
    refs: [stepId],
    tex: [],
    lean: null,
    suggest: null,
    check,
  };
}

/** 自分で書いた Lean への固定の講評（AI ではない。Lean の判定と教材の照合だけから作る） */
export function fixedReviewReply(a: TutorAttempt): TutorReply {
  const f = a.fixedFeedback;
  return { answer: f.answer, reading: null, reason: f.reason, hint: f.hint, refs: a.matchedStepId ? [a.matchedStepId] : [], tex: [], lean: null, suggest: null };
}

export function createFixedHintProvider(getLesson: (lessonId: string) => Lesson | undefined): TutorProvider {
  let n = 0;
  return {
    ...FIXED_HINT_PROVIDER_INFO,
    async ask(req) {
      const lesson = getLesson(req.lessonId);
      if (!lesson) throw new Error(`教材がありません: ${req.lessonId}`);
      if (req.attempt) return fixedReviewReply(req.attempt);
      return fixedHintReply(lesson, req.stepId, req.mode, n++);
    },
  };
}

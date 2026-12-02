/**
 * 音声・テキストの入力を、許可した構造化コマンド（allowlist）か質問に振り分ける。
 * 音声の文字起こしも手入力も、同じこの関数を通る。
 */
import { tr } from "./i18n.ts";
import { diagramRegionIds, findStep, pageOf } from "./lesson.ts";
import type { Lesson } from "./types.ts";

export type Command =
  | { name: "next_step" }
  | { name: "previous_step" }
  | { name: "go_to_step"; stepId: string }
  | { name: "highlight_diagram"; regionId?: string }
  | { name: "history_back" };

export const COMMAND_NAMES = ["next_step", "previous_step", "go_to_step", "highlight_diagram", "history_back"] as const;

export type Parsed =
  | { kind: "command"; command: Command }
  | { kind: "question"; text: string }
  | { kind: "clarify"; prompt: string; options: { label: string; parsed: Parsed }[] }
  | { kind: "reject"; reason: string }
  | { kind: "meta"; name: "help" | "explain" | "hint" | "provider" | "lesson" | "speak" | "quit" | "write" | "review" | "make"; arg?: string };

/** 外から来たコマンド（AI の提案など）も、ここで形と中身を検査してから使う */
export function validateCommand(raw: unknown, lesson: Lesson): { ok: true; command: Command } | { ok: false; reason: string } {
  const c = raw as { name?: unknown; stepId?: unknown; regionId?: unknown } | null;
  if (!c || typeof c.name !== "string" || !(COMMAND_NAMES as readonly string[]).includes(c.name)) {
    return { ok: false, reason: tr("許可されていない操作です", "That action is not allowed") };
  }
  if (c.name === "go_to_step") {
    if (typeof c.stepId !== "string" || !findStep(lesson, c.stepId)) {
      return { ok: false, reason: tr(`そのステップはありません（${String(c.stepId)}）`, `No such step (${String(c.stepId)})`) };
    }
    return { ok: true, command: { name: "go_to_step", stepId: c.stepId } };
  }
  if (c.name === "highlight_diagram") {
    if (c.regionId !== undefined) {
      if (typeof c.regionId !== "string" || !diagramRegionIds(lesson.content).includes(c.regionId)) {
        return { ok: false, reason: tr(`図にその領域はありません（${String(c.regionId)}）`, `The figure has no region ${String(c.regionId)}`) };
      }
      return { ok: true, command: { name: "highlight_diagram", regionId: c.regionId } };
    }
    return { ok: true, command: { name: "highlight_diagram" } };
  }
  return { ok: true, command: { name: c.name as "next_step" | "previous_step" | "history_back" } };
}

function normalize(text: string): string {
  return text
    .normalize("NFKC")
    .trim()
    .replace(/[。．.!！]+$/u, "")
    .replace(/\s+/g, " ");
}

const POLITE = /(を)?(して)?(ください|下さい|ちょうだい|お願いします?|おねがい(します)?|くれ|ほしい|欲しい)?$/u;
const QUESTION = /[?？]|なぜ|なんで|何|なに|どう|説明|教えて|意味|ヒント|わから|分から/u;

const NEXT = /^(次|つぎ)(の(一手|いって|言って|ステップ|手))?(へ|に)?(進んで|進む|すすんで|行って|いって|移動)?$|^(進んで|すすんで|先へ|進む)$/u;
const PREV = /^((一つ|ひとつ|1つ|一個)?(前|まえ)(の(一手|ステップ|手))?(へ|に)?(戻って|戻る|もどって|移動)?|(一つ|ひとつ|1つ)?(戻って|もどって|戻る))$/u;
const BACK = /^(履歴|さっき(の(ところ|所|場所))?)(を|に|へ)?(戻って|戻す|もどって|戻る|戻)$/u;
const GOTO = /^(ステップ|すてっぷ|step)\s*([0-9]+|[A-Za-z0-9_.\-]+)\s*(へ|に)?(移動|行って|いって|飛んで|とんで|進んで)?$|^([0-9]+)\s*(番|番目)(の(一手|ステップ))?(へ|に)?(移動|行って|いって|飛んで)?$/u;
/** 英語の移動の語（「next step」「go back」など。core は空白を除いてある） */
const NEXT_EN = /^(go(to)?)?(the)?next(step)?(please)?$/iu;
const PREV_EN = /^(goback|(go(to)?)?(the)?prev(ious)?(step)?|back(onestep)?)(please)?$/iu;
const DIAGRAM = /^図(を|の)?(強調|ハイライト|光らせ(て)?|目立たせ(て)?|ひからせ(て)?)/u;
/** 移動の語と質問の語が両方ある（「次の一手を説明して」など）→ 聞き返す */
const NAV_WORD = /(次|つぎ|前の|戻|もど|ステップ\s*[0-9]+)/u;

/** stepIndex：いまの手。「/go 3」「3 番目へ」は、いまの定理（ページ）の中の 3 手目 */
export function parseInput(input: string, lesson: Lesson, stepIndex = 0): Parsed {
  const text = normalize(input);
  if (text === "") return { kind: "reject", reason: tr("入力が空です", "Nothing was entered") };

  // 明示的なコマンド
  if (text.startsWith("/")) {
    const [head, ...rest] = text.slice(1).split(" ");
    const arg = rest.join(" ").trim() || undefined;
    switch (head) {
      case "next": case "n": return { kind: "command", command: { name: "next_step" } };
      case "prev": case "p": return { kind: "command", command: { name: "previous_step" } };
      case "back": return { kind: "command", command: { name: "history_back" } };
      case "go": case "step": return gotoParsed(arg ?? "", lesson, stepIndex);
      case "diagram": case "fig": {
        const v = validateCommand({ name: "highlight_diagram", regionId: arg }, lesson);
        return v.ok ? { kind: "command", command: v.command } : { kind: "reject", reason: v.reason };
      }
      case "help": case "?": return { kind: "meta", name: "help" };
      case "explain": return { kind: "meta", name: "explain" };
      case "hint": return { kind: "meta", name: "hint" };
      case "tutor": case "model": return { kind: "meta", name: "provider", arg };
      case "lesson": return { kind: "meta", name: "lesson", arg };
      case "speak": return { kind: "meta", name: "speak", ...(arg === "on" || arg === "off" ? { arg } : {}) };
      case "quit": case "q": return { kind: "meta", name: "quit" };
      case "write": case "w": return { kind: "meta", name: "write" };
      case "review": return { kind: "meta", name: "review" };
      case "make": return arg ? { kind: "meta", name: "make", arg: text.replace(/^\/make\s+/, "") } : { kind: "reject", reason: tr("/make のあとに、作りたい教材の内容を書いてください（例：/make 偶数どうしの和は偶数）", "Write what the lesson should cover after /make (e.g. /make the sum of two even numbers is even)") };
      default: return { kind: "reject", reason: tr(`知らないコマンドです: /${head}（/help で一覧）`, `Unknown command: /${head} (/help lists them)`) };
    }
  }

  // 「〇〇の教材を作って」は教材づくりの頼み
  if (/教材(を|に)?(作|つく)って|教材を?作成|教材にして|教材化して|(の|で)教材(が|を)?(ほしい|欲しい)/u.test(text)) return { kind: "meta", name: "make", arg: text.trim() };
  const core = text.replace(POLITE, "").replace(/\s/g, "");
  // 読み上げのオン・オフ（「読み上げを止めて」「読み上げオフ」「音声を消して」「読み上げて」）
  if (/^(読み上げ|音声|声)(を|は)?(止めて|とめて|やめて|オフ|OFF|off|消して|けして|切って|きって|いらない|不要)$/u.test(core)) return { kind: "meta", name: "speak", arg: "off" };
  if (/^(読み上げ|音声|声)(を|は)?(オン|ON|on|して|始めて|はじめて|つけて|入れて)$|^読み上げて$/u.test(core)) return { kind: "meta", name: "speak", arg: "on" };
  if (/^(自分で)?(書く|書いてみる|書いてみたい|練習する)$/u.test(core)) return { kind: "meta", name: "write" };
  if (/^(書いたの|自分の証明|私の証明|僕の証明)(を)?(見て|チェックして|添削して)$/u.test(core)) return { kind: "meta", name: "review" };
  if (NEXT.test(core)) return { kind: "command", command: { name: "next_step" } };
  if (PREV.test(core)) return { kind: "command", command: { name: "previous_step" } };
  if (NEXT_EN.test(core)) return { kind: "command", command: { name: "next_step" } };
  if (PREV_EN.test(core)) return { kind: "command", command: { name: "previous_step" } };
  if (BACK.test(core)) return { kind: "command", command: { name: "history_back" } };
  const g = GOTO.exec(core);
  if (g) return gotoParsed(g[2] ?? g[5] ?? "", lesson, stepIndex);
  if (DIAGRAM.test(core)) return { kind: "command", command: { name: "highlight_diagram" } };

  if (NAV_WORD.test(core) && QUESTION.test(text) && text.length <= 24) {
    const nav: Parsed = /前|戻|もど/u.test(core)
      ? { kind: "command", command: { name: "previous_step" } }
      : { kind: "command", command: { name: "next_step" } };
    return {
      kind: "clarify",
      prompt: tr(`「${text}」は、移動ですか、それとも質問ですか？`, `Is "${text}" a move or a question?`),
      options: [
        { label: nav.kind === "command" && nav.command.name === "previous_step" ? tr("一つ戻る", "Go back one step") : tr("次の一手へ移動する", "Go to the next step"), parsed: nav },
        { label: tr("いまの一手についての質問として送る", "Send it as a question about this step"), parsed: { kind: "question", text } },
      ],
    };
  }
  return { kind: "question", text };
}

function gotoParsed(arg: string, lesson: Lesson, stepIndex: number): Parsed {
  const n = Number(arg);
  const page = pageOf(lesson, stepIndex);
  const step = Number.isInteger(n) && n >= 1 ? (n <= page.count ? lesson.steps[page.first + n - 1] : undefined) : findStep(lesson, arg);
  if (!step) return { kind: "reject", reason: tr(`そのステップはありません（${arg || "番号なし"}）。この定理は 1〜${page.count} 手、または stepId を指定してください`, `No such step (${arg || "no number"}). This theorem has steps 1-${page.count}; give a number or a stepId`) };
  return { kind: "command", command: { name: "go_to_step", stepId: step.stepId } };
}

export function isHintRequest(question: string): boolean {
  return /ヒント|答えは言わ|答えを言わ|答えなし|自分で考え/u.test(question);
}

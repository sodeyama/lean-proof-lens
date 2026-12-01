/**
 * 音声の入出力のうち、環境に依存しない部分（Web と共用）。
 * - 文字起こしの直し：音声認識が間違えやすい数学の言葉を直す
 * - 認識の手がかり：教材の言葉を音声認識に渡す
 * - 読み上げ用の文：$…$ の TeX を、読み上げで意味が通る日本語にする
 */
import type { LessonContent } from "./types.ts";

/** 音声認識がよく間違える言い方 → 正しい言葉。左は正規表現 */
const CORRECTIONS: [RegExp, string][] = [
  [/和(集|収|修|周|習)(号|郷|合|業)/g, "和集合"],
  [/補(集|収|修|周|習|充)(号|郷|合|業)/g, "補集合"],
  [/(?<![和補])(?:集号|収合|修号)/g, "集合"],
  [/共通(部品|分)(?!分)/g, "共通部分"],
  [/部分(集号|収合|修号)/g, "部分集合"],
  [/開(集|収|修)(号|合)/g, "開集合"],
  [/閉(集|収|修)(号|合)/g, "閉集合"],
  [/排(中|虫)(率|立|律)/g, "排中律"],
  [/ド(・)?モルガン/g, "ド・モルガン"],
  [/(次|つぎ)の(一手|いって|言って|一点|1手|1点)/g, "次の一手"],
  [/(一つ|ひとつ|1つ)(戻って|もどって)/g, "一つ戻って"],
  [/リーン/g, "Lean"],
];

export function normalizeTranscript(text: string): string {
  let s = text.trim();
  for (const [re, to] of CORRECTIONS) s = s.replace(re, to);
  return s;
}

/** 音声認識に渡す言葉（教材の題名と、よく使う言い回し） */
export function speechHints(content?: Pick<LessonContent, "title" | "parts" | "steps">): string[] {
  const base = [
    "和集合", "共通部分", "補集合", "部分集合", "開集合", "排中律", "ド・モルガン", "外延性",
    "次の一手", "一つ戻って", "図を強調して", "この一手を説明して", "答えは言わずヒントだけ",
    "ゴール", "仮定", "タクティク", "Lean", "intro", "exact", "constructor", "simp", "rcases", "by_cases",
  ];
  if (!content) return base;
  const extra = [content.title, ...content.parts.map((p) => p.title), ...content.steps.map((s) => s.title)];
  return [...new Set([...base, ...extra])].slice(0, 100);
}

// ---------------------------------------------------------------------------
// 読み上げ

const SAY: Record<string, string> = {
  cup: " と ", cap: " と ", setminus: " から引いた ", subseteq: " は次に含まれる ", subset: " は次に含まれる ",
  in: " は次に属する ", notin: " は次に属さない ", forall: "任意の ", exists: "ある ",
  iff: " と同値 ", Leftrightarrow: " と同値 ", leftrightarrow: " と同値 ", Rightarrow: " ならば ", implies: " ならば ", to: " ならば ",
  lnot: "でない ", neg: "でない ", land: " かつ ", wedge: " かつ ", lor: " または ", vee: " または ",
  le: " 以下 ", leq: " 以下 ", ge: " 以上 ", geq: " 以上 ", lt: " より小さい ", ne: " と等しくない ", neq: " と等しくない ",
  emptyset: "空集合", varnothing: "空集合", mathbb: "", text: "", mathrm: "",
};

/** TeX を、聞いて分かる日本語に近づける（厳密ではない。画面の数式が正） */
export function texToSpeech(tex: string): string {
  let s = tex;
  // 補集合：(A \cup B)^c → 「A と B の和集合」の補集合、と読むのは難しいので、記号ごとに読む
  s = s.replace(/\^\{?c\}?/g, " の補集合");
  s = s.replace(/\\cup/g, " カップ ").replace(/\\cap/g, " キャップ ");
  s = s.replace(/\\([A-Za-z]+)/g, (_, name: string) => SAY[name] ?? " ");
  s = s.replace(/=/g, " イコール ").replace(/</g, " 小なり ").replace(/[{}\\]/g, " ").replace(/\(/g, " かっこ ").replace(/\)/g, " かっこ閉じ ");
  return s.replace(/\s+/g, " ").trim();
}

/** 文中の $…$ を読み上げ用にする */
export function speechText(text: string): string {
  return text.replace(/\$([^$]+)\$/g, (_, tex: string) => ` ${texToSpeech(tex)} `).replace(/\s+/g, " ").trim();
}

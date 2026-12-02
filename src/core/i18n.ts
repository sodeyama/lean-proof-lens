/**
 * 画面の言語（日本語・英語）。既定は日本語。--lang en（LPL_LANG=en）のとき英語にする。
 * 文字列はその場で tr("日本語", "English") と両方書く（辞書を引かないので、取り違えが起きない）。
 */
export type Lang = "ja" | "en";

let lang: Lang = "ja";

export function setLang(l: string | undefined): void {
  lang = l === "en" ? "en" : "ja";
}

export function getLang(): Lang {
  return lang;
}

/** 画面に出す文字列：日本語と英語を並べて書き、いまの言語のほうを返す */
export function tr(ja: string, en: string): string {
  return lang === "en" ? en : ja;
}

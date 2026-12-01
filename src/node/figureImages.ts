/**
 * 図（SVG）を PNG にする（@resvg/resvg-js）。端末へは数式の画像と同じ Kitty の道で送る（src/tui/math.ts）。
 *
 * フォントは、使うものだけを読み込む（システムの全フォントを読むと 1 枚 2 秒ほどかかる。絞れば 10〜60ms）。
 * 日本語：ヒラギノ角ゴシック（macOS）か Noto Sans CJK（Linux）。数学記号：STIX Two Math・Apple Symbols。
 * 見つからなければシステムのフォントを読む（遅いが描ける）。同じ図は覚えておき、二度は描かない。
 *
 * 環境変数
 *   LPL_FIGURE_FONTS  追加で読むフォントのファイル（: 区切り）
 */
import { existsSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const require = createRequire(import.meta.url);

function findFonts(env: NodeJS.ProcessEnv): string[] {
  const out: string[] = [];
  const add = (p: string) => existsSync(p) && !out.includes(p) && out.push(p);
  const mac = "/System/Library/Fonts";
  if (existsSync(mac)) {
    // macOS のファイル名は分解形（濁点が別の文字）なので、正規化して比べる
    for (const f of readdirSync(mac)) if (/^ヒラギノ角ゴシック W[36]\.ttc$/.test(f.normalize("NFC"))) add(join(mac, f));
    add(join(mac, "Apple Symbols.ttf"));
    add(join(mac, "Supplemental", "STIXTwoMath.otf"));
  }
  for (const p of [
    "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
    "/usr/share/fonts/noto-cjk/NotoSansCJK-Regular.ttc",
    "/usr/share/fonts/google-noto-cjk/NotoSansCJK-Regular.ttc",
    "/usr/share/fonts/opentype/stix/STIXTwoMath-Regular.otf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
  ])
    add(p);
  for (const p of (env.LPL_FIGURE_FONTS ?? "").split(":").filter(Boolean)) add(p);
  return out;
}

/** SVG（文字列）と描く幅（px）から、PNG の base64 を返す係。resvg が使えなければ undefined */
export function createFigureRenderer(env: NodeJS.ProcessEnv = process.env): ((svg: string, widthPx: number) => string | undefined) | undefined {
  let Resvg: new (svg: string, opts: unknown) => { render(): { asPng(): Buffer } };
  try {
    Resvg = require("@resvg/resvg-js").Resvg;
  } catch {
    return undefined;
  }
  const fonts = findFonts(env);
  const hasCjk = fonts.some((f) => /ヒラギノ|Hiragino|NotoSansCJK/i.test(f.normalize("NFC")));
  const font = hasCjk
    ? { loadSystemFonts: false, fontFiles: fonts, defaultFontFamily: "Hiragino Sans" }
    : { loadSystemFonts: true, fontFiles: fonts };
  const cache = new Map<string, string | undefined>();
  return (svg, widthPx) => {
    const k = `${widthPx}\u0000${svg}`;
    if (!cache.has(k)) {
      try {
        cache.set(k, new Resvg(svg, { fitTo: { mode: "width", value: widthPx }, font }).render().asPng().toString("base64"));
      } catch {
        cache.set(k, undefined);
      }
    }
    return cache.get(k);
  };
}

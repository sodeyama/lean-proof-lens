/**
 * terminal-math（tmath）で TeX を組版した PNG を作り、Kitty グラフィックスの仮想配置で端末に送る。
 *
 * - 組版は `tmath mod-render`（JSON を標準入力に渡し、PNG を base64 で受け取る）。
 *   TeX もネットワークも使わず、1 回の呼び出しで数 ms。
 * - 送信は `a=T,U=1`（仮想配置）。画面上の位置は TUI が書くプレースホルダの文字で決まる（src/tui/math.ts）。
 * - 画像 ID は 1〜255（256 色の文字色で表せる範囲。中継で 24bit 色が落ちても消えない）。
 *
 * 環境変数
 *   LPL_MATH_IMAGES  1 で端末の判定を飛ばして使う、0 で使わない（既定：対応する端末なら使う）
 *   LPL_TMATH_BIN    tmath の場所（既定 tmath）
 *   LPL_MATH_FG      数式の色（#rrggbb。既定 #f0b4ff）
 */
import { spawnSync } from "node:child_process";
import type { MathImage, MathImager, MathTexItem } from "../core/mathImage.ts";
import { commandExists } from "./tutorProviders.ts";

const MAX_ITEMS_PER_CALL = 64;
const MAX_ID = 255;
const CHUNK = 4096;

export interface MathImageSupport {
  imager?: MathImager;
  reason: string;
}

/** Kitty グラフィックスの Unicode プレースホルダを描ける端末か（環境変数からの推定） */
function terminalSupportsPlaceholders(env: NodeJS.ProcessEnv): string | undefined {
  const names = [env.TERM_PROGRAM, env.TERM, env.LC_TERMINAL].filter(Boolean).join(" ").toLowerCase();
  if (/ghostty|kitty|herdr|wezterm/.test(names)) return names;
  if (env.KITTY_WINDOW_ID || env.GHOSTTY_RESOURCES_DIR) return "kitty/ghostty";
  return undefined;
}

export function detectMathImages(env: NodeJS.ProcessEnv = process.env, out: NodeJS.WriteStream = process.stdout): MathImageSupport {
  const mode = env.LPL_MATH_IMAGES;
  if (mode === "0") return { reason: "数式は文字で表示（LPL_MATH_IMAGES=0）。" };
  const bin = env.LPL_TMATH_BIN ?? "tmath";
  if (!commandExists(bin)) return { reason: "tmath が見つからないため、数式は文字で表示します（terminal-math を入れると画像で組版）。" };
  if (!out.isTTY) return { reason: "端末ではないため、数式は文字で表示します。" };
  const term = terminalSupportsPlaceholders(env);
  if (mode !== "1" && !term) {
    return { reason: `この端末（${env.TERM_PROGRAM ?? env.TERM ?? "不明"}）は Kitty の画像に対応しているか分からないため、数式は文字で表示します。対応していれば LPL_MATH_IMAGES=1 で画像にできます。` };
  }
  const fg = /^#[0-9a-fA-F]{6}$/.test(env.LPL_MATH_FG ?? "") ? env.LPL_MATH_FG! : "#f0b4ff";
  const imager = new TmathImager(bin, fg, (s) => out.write(s), !!env.TMUX);
  return { imager, reason: `数式は tmath で組版した画像（${term ?? "LPL_MATH_IMAGES=1"}）。t で TeX の原表記。` };
}

interface Entry {
  key: string;
  image: MathImage | null; // null は tmath が描けなかったもの（文字で出す）
}

export class TmathImager implements MathImager {
  readonly label = "tmath";
  private readonly cache = new Map<string, Entry>();
  private readonly byId = new Map<number, string>();
  private nextId = 1;
  private failed = false;

  constructor(
    private readonly bin: string,
    private readonly fg: string,
    private readonly write: (s: string) => void,
    private readonly tmux: boolean,
  ) {}

  private static key(tex: string, display: boolean): string {
    return `${display ? "D" : "I"}\u0000${tex}`;
  }

  get(tex: string, display: boolean): MathImage | undefined {
    const k = TmathImager.key(tex, display);
    if (!this.cache.has(k)) this.prepare([{ tex, display }]);
    return this.cache.get(k)?.image ?? undefined;
  }

  png(key: string, pngBase64: () => string | undefined, columns: number, rows: number): MathImage | undefined {
    const k = `P\u0000${key}\u0000${columns}x${rows}`;
    if (!this.cache.has(k)) {
      const b64 = this.failed ? undefined : pngBase64();
      if (!b64) {
        this.cache.set(k, { key: k, image: null });
      } else {
        const id = this.allocateId(k);
        this.transmit(id, b64, columns, rows);
        this.cache.set(k, { key: k, image: { id, columns, rows } });
      }
    }
    return this.cache.get(k)?.image ?? undefined;
  }

  prepare(items: MathTexItem[]): void {
    if (this.failed) return;
    const seen = new Set<string>();
    const todo = items.filter((it) => {
      const k = TmathImager.key(it.tex, it.display);
      if (this.cache.has(k) || seen.has(k) || it.tex.trim() === "") return false;
      seen.add(k);
      return true;
    });
    for (let i = 0; i < todo.length; i += MAX_ITEMS_PER_CALL) this.renderBatch(todo.slice(i, i + MAX_ITEMS_PER_CALL));
  }

  private renderBatch(batch: MathTexItem[]): void {
    const request = { v: 1, items: batch.map((it, i) => ({ id: `m${i}`, tex: it.tex, display: it.display })), fg: this.fg, max_columns: 160 };
    const res = spawnSync(this.bin, ["mod-render"], { input: JSON.stringify(request), encoding: "utf8", timeout: 5000, maxBuffer: 8 * 1024 * 1024 });
    let parsed: { items?: { id: string; ok: boolean; png?: string; columns?: number; rows?: number }[] } | undefined;
    try {
      parsed = res.status === 0 ? JSON.parse(res.stdout) : undefined;
    } catch {
      parsed = undefined;
    }
    if (!parsed?.items) {
      // tmath そのものが動かない。以後は呼ばず、全部文字で出す
      if (res.error || res.status === null) this.failed = true;
      for (const it of batch) this.cache.set(TmathImager.key(it.tex, it.display), { key: TmathImager.key(it.tex, it.display), image: null });
      return;
    }
    const byReqId = new Map(parsed.items.map((x) => [x.id, x]));
    batch.forEach((it, i) => {
      const k = TmathImager.key(it.tex, it.display);
      const r = byReqId.get(`m${i}`);
      if (!r?.ok || !r.png || !r.columns || !r.rows) {
        this.cache.set(k, { key: k, image: null });
        return;
      }
      const id = this.allocateId(k);
      this.transmit(id, r.png, r.columns, r.rows);
      this.cache.set(k, { key: k, image: { id, columns: r.columns, rows: r.rows } });
    });
  }

  /** 1〜255 を順に使い、一周したら古いものを捨てる（捨てた数式は次に要るとき描き直す） */
  private allocateId(key: string): number {
    const id = this.nextId;
    this.nextId = this.nextId >= MAX_ID ? 1 : this.nextId + 1;
    const old = this.byId.get(id);
    if (old !== undefined) this.cache.delete(old);
    this.byId.set(id, key);
    return id;
  }

  private apc(body: string): string {
    const seq = `\x1b_G${body}\x1b\\`;
    // tmux の中では passthrough で包む（ESC を二重にする）
    return this.tmux ? `\x1bPtmux;${seq.replace(/\x1b/g, "\x1b\x1b")}\x1b\\` : seq;
  }

  private transmit(id: number, pngBase64: string, columns: number, rows: number): void {
    let out = this.apc(`a=d,d=I,i=${id},q=2`);
    for (let off = 0; off < pngBase64.length; off += CHUNK) {
      const chunk = pngBase64.slice(off, off + CHUNK);
      const more = off + CHUNK < pngBase64.length ? 1 : 0;
      out += off === 0 ? this.apc(`a=T,f=100,t=d,i=${id},U=1,c=${columns},r=${rows},q=2,m=${more};${chunk}`) : this.apc(`m=${more};${chunk}`);
    }
    this.write(out);
  }
}

/**
 * 常駐の Lean（lean/Extract.lean の --server）。Mathlib を一度だけ読み込み、
 * 以後は学習者が書いた Lean や AI の例を 1 秒前後で検査する（Node 専用）。
 *
 * - 起動に時間がかかる（Mathlib 5.6 GB を読み込む。空きメモリが少ないと数分）ので、TUI の起動と同時に裏で始める。
 * - 要求は 1 件ずつ順に送る。1 件が長すぎたら（既定 90 秒）止めて起動し直す。
 * - 送るのは import Mathlib だけのファイル。学習者のコードはファイルに書かず、標準入力で渡す。
 */
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { createInterface, type Interface } from "node:readline";
import { parseRawExtraction, type RawExtraction } from "../core/proofData.ts";
import { run } from "./lean.ts";
import { LEAN_DIR } from "./paths.ts";

export type LeanServerStatus = { state: "idle" | "starting" | "ready" | "failed"; message: string; since: number };

const BIN = join(LEAN_DIR, ".lake/build/bin/extract");
const REQUEST_TIMEOUT_MS = Number(process.env.LPL_LEAN_TIMEOUT_MS ?? 90_000);

interface Pending {
  resolve: (r: RawExtraction) => void;
  reject: (e: Error) => void;
  timer: NodeJS.Timeout;
}

export class LeanServer {
  private proc: ChildProcess | null = null;
  private rl: Interface | null = null;
  private queue: { code: string; path: string; pending: Pending }[] = [];
  private inflight: Pending | null = null;
  private listeners = new Set<(s: LeanServerStatus) => void>();
  status: LeanServerStatus = { state: "idle", message: "Lean は未起動", since: Date.now() };

  onStatus(fn: (s: LeanServerStatus) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private set(state: LeanServerStatus["state"], message: string) {
    this.status = { state, message, since: Date.now() };
    for (const fn of this.listeners) fn(this.status);
  }

  /** 裏で起動する。準備ができたら status が ready になる */
  async start(): Promise<void> {
    if (this.proc || this.status.state === "starting") return;
    this.set("starting", "Lean を準備中（Mathlib の読み込み。数十秒〜数分）");
    try {
      if (!existsSync(BIN)) {
        const b = await run("lake", ["build", "extract"], { cwd: LEAN_DIR, timeoutMs: 600_000 });
        if (b.code !== 0) throw new Error(`抽出器をビルドできません: ${b.stderr.slice(-200)}`);
      }
      const lp = await run("lake", ["env", "printenv", "LEAN_PATH"], { cwd: LEAN_DIR, timeoutMs: 60_000 });
      if (lp.code !== 0 || !lp.stdout.trim()) throw new Error("LEAN_PATH を取得できません（lake が使えるか確かめてください）");
      const proc = spawn(BIN, ["--server"], { cwd: LEAN_DIR, env: { ...process.env, LEAN_PATH: lp.stdout.trim() }, stdio: ["pipe", "pipe", "pipe"] });
      this.proc = proc;
      let stderr = "";
      proc.stderr?.on("data", (d) => (stderr = (stderr + String(d)).slice(-500)));
      const rl = createInterface({ input: proc.stdout! });
      this.rl = rl;
      rl.on("line", (line) => this.onLine(line));
      proc.on("close", (code) => {
        const wasReady = this.status.state === "ready";
        this.proc = null;
        this.rl = null;
        this.failInflight(new Error(`Lean が終了しました（${code}）`));
        if (this.status.state !== "idle") this.set("failed", `Lean が止まりました${wasReady ? "" : `（${stderr.trim().split("\n").pop() ?? ""}）`}。Ctrl+L で起動し直せます。`);
      });
      proc.on("error", (e) => this.set("failed", `Lean を起動できません: ${e.message}`));
    } catch (e) {
      this.set("failed", (e as Error).message);
    }
  }

  private onLine(line: string) {
    let j: Record<string, unknown>;
    try {
      j = JSON.parse(line);
    } catch {
      return;
    }
    if (j.ready === true) {
      this.set("ready", `Lean ${String(j.leanVersion ?? "")} 準備完了`);
      this.pump();
      return;
    }
    const p = this.inflight;
    if (!p) return;
    this.inflight = null;
    clearTimeout(p.timer);
    if (typeof j.error === "string") p.reject(new Error(j.error));
    else {
      try {
        p.resolve(parseRawExtraction(j));
      } catch (e) {
        p.reject(e as Error);
      }
    }
    this.pump();
  }

  private pump() {
    if (this.inflight || this.status.state !== "ready" || !this.proc) return;
    const next = this.queue.shift();
    if (!next) return;
    this.inflight = next.pending;
    next.pending.timer = setTimeout(() => {
      // 長すぎる検査は止めて起動し直す（無限ループなど）
      this.failInflight(new Error(`Lean の検査が ${REQUEST_TIMEOUT_MS / 1000} 秒で終わりませんでした`));
      this.restart();
    }, REQUEST_TIMEOUT_MS);
    this.proc.stdin?.write(`${JSON.stringify({ path: next.path, code: next.code })}\n`);
  }

  private failInflight(e: Error) {
    const p = this.inflight;
    this.inflight = null;
    if (p) {
      clearTimeout(p.timer);
      p.reject(e);
    }
  }

  /** 検査する。準備中なら待つ。新しい要求が来たら、まだ送っていない古い要求は捨てる（最新だけ） */
  check(code: string, path = "Practice.lean", opts: { replacePending?: boolean } = {}): Promise<RawExtraction> {
    if (this.status.state === "idle" || this.status.state === "failed") void this.start();
    if (opts.replacePending) {
      for (const q of this.queue.splice(0)) q.pending.reject(new Error("新しい内容で検査し直します"));
    }
    return new Promise((resolve, reject) => {
      this.queue.push({ code, path, pending: { resolve, reject, timer: setTimeout(() => {}, 0) } });
      this.pump();
    });
  }

  restart(): void {
    this.stop();
    void this.start();
  }

  stop(): void {
    this.set("idle", "Lean は未起動");
    this.proc?.kill("SIGKILL");
    this.proc = null;
    this.rl?.close();
    this.rl = null;
    this.failInflight(new Error("Lean を止めました"));
    for (const q of this.queue.splice(0)) q.pending.reject(new Error("Lean を止めました"));
  }
}

/** Mathlib の個別の import を「import Mathlib」一つにまとめる（常駐の Lean は Mathlib 全体を読み込み済み） */
export function useWholeMathlib(code: string): string {
  const lines = code.split("\n");
  const body = lines.filter((l) => !/^\s*import\s+Mathlib(\.|\s|$)/.test(l));
  return ["import Mathlib", ...body].join("\n");
}

/** 行番号を変えずに、Mathlib の import を「import Mathlib」1 行にする（ほかの import 行は空にする） */
export function wholeMathlibKeepingLines(code: string): string {
  let first = true;
  return code
    .split("\n")
    .map((l) => {
      if (!/^\s*import\s+Mathlib(\.|\s|$)/.test(l)) return l;
      if (first) {
        first = false;
        return "import Mathlib";
      }
      return "";
    })
    .join("\n");
}

/**
 * Web 版のための HTTP API（まだ画面は無い。TUI と同じ core を使う）。
 *
 * ブラウザに渡すのは検証済みの教材データとチューターの返答だけ。
 * - チューターへの依頼は、サーバーが教材 ID と stepId から組み立てる（ブラウザから送られたゴールは使わない）
 * - claude / codex の CLI や API キーはサーバー側にだけある
 * - AI の Lean の例の検証は別サービスに分ける前提で、既定では無効（LPL_ENABLE_VERIFY=1 で手元だけ有効）
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { findStep } from "../core/lesson.ts";
import { buildTutorRequest, type TutorMode, type TutorProvider } from "../core/tutor.ts";
import type { Lesson } from "../core/types.ts";
import type { VerifyResult } from "../node/generatedRunner.ts";
import type { GeneratedLean } from "../core/tutor.ts";

export interface ServerDeps {
  lessons: Lesson[];
  providers: TutorProvider[];
  /** 検証サービス。無ければ /api/verify は 501 */
  verify?: (gen: GeneratedLean) => Promise<VerifyResult>;
}

const MAX_BODY = 64 * 1024;

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  let body = "";
  for await (const chunk of req) {
    body += chunk;
    if (body.length > MAX_BODY) throw new HttpError(413, "本文が大きすぎます");
  }
  try {
    const v = JSON.parse(body || "{}");
    if (typeof v !== "object" || v === null || Array.isArray(v)) throw new Error();
    return v as Record<string, unknown>;
  } catch {
    throw new HttpError(400, "JSON を読めません");
  }
}

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

function send(res: ServerResponse, status: number, data: unknown) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(JSON.stringify(data));
}

const providerInfo = (p: TutorProvider) => ({ id: p.id, label: p.label, external: p.external, destination: p.destination, isAI: p.isAI });

export function createApiServer(deps: ServerDeps): Server {
  let n = 0;
  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://localhost");
      const parts = url.pathname.split("/").filter(Boolean);
      if (req.method === "GET" && url.pathname === "/api/health") {
        return send(res, 200, { ok: true, providers: deps.providers.map(providerInfo), verify: !!deps.verify });
      }
      if (req.method === "GET" && url.pathname === "/api/lessons") {
        return send(res, 200, deps.lessons.map((l) => ({ id: l.content.id, title: l.content.title, verified: l.proof.report.verified, steps: l.steps.length })));
      }
      if (req.method === "GET" && parts[0] === "api" && parts[1] === "lessons" && parts[2] && parts.length === 3) {
        const l = deps.lessons.find((x) => x.content.id === parts[2]);
        if (!l) throw new HttpError(404, "教材がありません");
        return send(res, 200, l);
      }
      if (req.method === "POST" && url.pathname === "/api/tutor") {
        const b = await readJson(req);
        const l = deps.lessons.find((x) => x.content.id === b.lessonId);
        if (!l) throw new HttpError(400, "教材がありません");
        const step = typeof b.stepId === "string" ? findStep(l, b.stepId) : undefined;
        if (!step) throw new HttpError(400, "そのステップはありません");
        const question = typeof b.question === "string" ? b.question.slice(0, 2000) : "";
        if (!question.trim()) throw new HttpError(400, "質問が空です");
        const provider = deps.providers.find((p) => p.id === b.providerId) ?? deps.providers[0];
        if (!provider) throw new HttpError(503, "チューターがありません");
        const mode = (["hint", "explain", "free"] as TutorMode[]).includes(b.mode as TutorMode) ? (b.mode as TutorMode) : undefined;
        const requestId = `s${++n}-${Date.now()}`;
        const tutorReq = buildTutorRequest(l, step, question, { requestId, mode });
        try {
          const reply = await provider.ask(tutorReq);
          // 返答には、どの手についての答えかを必ず付ける（クライアントは画面を勝手に動かさない）
          return send(res, 200, { requestId, lessonId: l.content.id, stepId: step.stepId, source: provider.id, isAI: provider.isAI, reply });
        } catch (e) {
          throw new HttpError(502, `${provider.label} から返答を得られませんでした: ${(e as Error).message.slice(0, 300)}`);
        }
      }
      if (req.method === "POST" && url.pathname === "/api/verify") {
        if (!deps.verify) throw new HttpError(501, "検証サービスは無効です");
        const b = await readJson(req);
        if (typeof b.code !== "string") throw new HttpError(400, "code がありません");
        const r = await deps.verify({ code: b.code, purpose: String(b.purpose ?? ""), stepNotes: [] });
        return send(res, 200, r.kind === "verified" ? { kind: r.kind, lesson: r.lesson } : r.kind === "failed" ? { kind: r.kind, problems: r.problems } : r);
      }
      throw new HttpError(404, "ありません");
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      send(res, status, { error: (e as Error).message });
    }
  });
}

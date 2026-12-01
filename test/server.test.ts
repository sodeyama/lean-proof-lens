import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createFixedHintProvider, type TutorProvider } from "../src/core/tutor.ts";
import { createApiServer } from "../src/server/http.ts";
import { lessons } from "./helpers.ts";

let base = "";
let seen: string[] = [];
const server = createApiServer({
  lessons: lessons(),
  providers: [
    {
      ...createFixedHintProvider((id) => lessons().find((l) => l.content.id === id)),
      async ask(req) {
        seen.push(`${req.stepId}|${req.goalsBefore[0] ?? ""}`);
        return { answer: "ok", reading: null, reason: null, hint: null, refs: [req.stepId], tex: [], lean: null, suggest: null };
      },
    } as TutorProvider,
  ],
});
beforeAll(async () => {
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => server.close());

describe("Web 用 API", () => {
  it("教材の一覧と中身（検証済みデータ）を返す", async () => {
    const list = await (await fetch(`${base}/api/lessons`)).json();
    expect(list.map((l: { id: string }) => l.id)).toContain("de-morgan");
    const l = await (await fetch(`${base}/api/lessons/de-morgan`)).json();
    expect(l.proof.report.verified).toBe(true);
  });

  it("チューターへの依頼はサーバーが教材から組み立てる（送られたゴールは使わない）", async () => {
    seen = [];
    const r = await fetch(`${base}/api/tutor`, {
      method: "POST",
      body: JSON.stringify({ lessonId: "de-morgan", stepId: "dm.unfold", question: "なぜ？", goalsBefore: ["⊢ False"] }),
    });
    const j = await r.json();
    expect(j.stepId).toBe("dm.unfold");
    expect(seen[0]).toContain("x ∈ (A ∪ B)ᶜ ↔ x ∈ Aᶜ ∩ Bᶜ");
    expect(seen[0]).not.toContain("⊢ False");
  });

  it("存在しない stepId は拒否、検証サービスは既定で無効", async () => {
    const r = await fetch(`${base}/api/tutor`, { method: "POST", body: JSON.stringify({ lessonId: "de-morgan", stepId: "ghost", question: "q" }) });
    expect(r.status).toBe(400);
    const v = await fetch(`${base}/api/verify`, { method: "POST", body: JSON.stringify({ code: "example : True := trivial" }) });
    expect(v.status).toBe(501);
  });
});

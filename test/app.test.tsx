import { render } from "ink-testing-library";
import { describe, expect, it } from "vitest";
import { createFixedHintProvider, type TutorProvider, type TutorReply, type TutorRequest } from "../src/core/tutor.ts";
import { App, type Services } from "../src/tui/App.tsx";
import { lessons } from "./helpers.ts";

const tick = (ms = 50) => new Promise((r) => setTimeout(r, ms));

/** 画面に text が出るまで待つ（最大 3 秒。負荷で遅いときの不安定さを避ける） */
async function waitFor(frame: () => string, text: string, ms = 3000) {
  const end = Date.now() + ms;
  while (Date.now() < end && !frame().includes(text)) await tick(50);
}
/** 画面が落ち着く（続けて 2 回同じ）まで待つ。教材が多いと 1 回の描画が重く、決まった待ち時間では足りない */
async function settled(frame: () => string) {
  let prev = "";
  for (let waited = 0, same = 0; waited < 2000 && same < 2; waited += 25) {
    await tick(25);
    const f = frame();
    same = f === prev ? same + 1 : 0;
    prev = f;
  }
}
const DM = () => lessons().findIndex((l) => l.content.id === "de-morgan");

function deferredProvider() {
  const calls: { req: TutorRequest; resolve: (r: TutorReply) => void; reject: (e: Error) => void }[] = [];
  const p: TutorProvider = {
    id: "fake",
    label: "テスト用 AI",
    external: true,
    destination: "テスト（送信しない）",
    isAI: true,
    ask: (req) => new Promise<TutorReply>((resolve, reject) => calls.push({ req, resolve, reject })),
  };
  return { p, calls };
}

const fixed = () => createFixedHintProvider((id) => lessons().find((l) => l.content.id === id));

function mount(services: Partial<Services> = {}, columns = 180) {
  const r = render(
    <App lessons={lessons()} initialLesson={DM()} size={{ columns, rows: 60 }} services={{ providers: [fixed()], ...services }} />,
  );
  // 打った後は、画面が落ち着く（続けて 2 回同じ）まで待つ。教材が多いと 1 回の描画が重く、決まった待ち時間では足りない
  const type = async (s: string) => {
    r.stdin.write(s);
    await settled(() => r.lastFrame() ?? "");
  };
  return { ...r, type, frame: () => r.lastFrame() ?? "" };
}


describe("TUI", () => {
  it("次へ・一つ戻って で、ステージの紙の証明・Lean の行・前後の状態がそろって動く", async () => {
    const app = mount();
    await app.type("\x0e"); // Ctrl+N
    await app.type("\x1b[C"); // →（入力欄が空なら次の一手）
    expect(app.frame()).toContain("一手 3/11  ↔ を二方向に分ける");
    expect(app.frame()).toMatch(/┃\s*3\s+constructor/); // 対訳でいまの手に太線
    expect(app.frame()).toContain("ゴールが 1 つから 2 つになった");

    await app.type("一つ戻って");
    await app.type("\r");
    const f = app.frame();
    expect(f).toContain("一手 2/11  所属を論理式に言い換える");
    expect(f).toMatch(/┃\s*2\s+simp only/);
    expect(f).toContain("¬(x ∈ A ∨ x ∈ B) ↔ ¬x ∈ A ∧ ¬x ∈ B");
    app.unmount();
  });

  it("↑↓ で Lean の行を選ぶと、その行の手に移る", async () => {
    const app = mount();
    // 21 行（1 手目）→ 22 行（印の行。どの手にも入らないのでカーソルだけ）→ 23 行（2 手目）
    await app.type("\x1b[B");
    expect(app.frame()).toContain("一手 1/11");
    await app.type("\x1b[B");
    expect(app.frame()).toContain("一手 2/11  所属を論理式に言い換える");
    for (let i = 0; i < 4; i++) await app.type("\x1b[B");
    expect(app.frame()).toContain("一手 4/11");
    await app.type("\x1b[A");
    await app.type("\x1b[A");
    expect(app.frame()).toContain("一手 3/11");
    app.unmount();
  });

  it("「この一手を説明して」は現在の stepId で聞き、古い返答が届いても画面を動かさない", async () => {
    const { p, calls } = deferredProvider();
    const app = mount({ providers: [p, fixed()] });
    await app.type("\x0e"); // 2 手目
    await app.type("この一手を説明して");
    await app.type("\r");
    expect(calls).toHaveLength(1);
    expect(calls[0]!.req.stepId).toBe("dm.unfold");
    expect(calls[0]!.req.goalsBefore[0]).toContain("x ∈ (A ∪ B)ᶜ ↔ x ∈ Aᶜ ∩ Bᶜ");

    await app.type("\x0e");
    await app.type("\x0e"); // 4 手目へ
    calls[0]!.resolve({ answer: "所属を論理式に読み替えています。", reading: null, reason: null, hint: null, refs: ["dm.unfold"], tex: [], lean: null, suggest: { name: "go_to_step", stepId: "dm.unfold" } });
    await waitFor(app.frame, "所属を論理式に読み替えています。");
    const f = app.frame();
    expect(f).toContain("一手 4/11");
    expect(f).toContain("所属を論理式に読み替えています。");
    expect(f).toContain("（dm.unfold について）");
    expect(f).toContain("AI（fake）");
    app.unmount();
  });

  it("モデルの障害では、案内を出して固定ヒント（AI ではないと表示）で続ける", async () => {
    const { p, calls } = deferredProvider();
    const app = mount({ providers: [p, fixed()] });
    await app.type("ここ、何を証明してる？");
    await app.type("\r");
    calls[0]!.reject(new Error("network down"));
    await tick(150);
    const f = app.frame();
    expect(f).toContain("返答を得られませんでした");
    expect(f).toContain("固定ヒント（AI ではない）");
    expect(f).toContain("一手 1/11"); // 画面は動かない
    app.unmount();
  });

  it("音声が未設定なら、動くように見せずに案内する", async () => {
    const app = mount({ voice: { supported: false, description: "音声入力は未設定（ffmpeg が見つからない）", start() {}, stop: async () => "", cancel() {} } });
    await app.type("\x12"); // Ctrl+R
    expect(app.frame()).toContain("ffmpeg が見つからない");
    expect(app.frame()).toContain("同じ操作ができます");
    expect(app.frame()).not.toContain("録音中");
    app.unmount();
  });

  it("話している途中の文字が入力欄に出て、止めると操作（次の一手）はすぐ実行する", async () => {
    let push: ((u: { text: string; level?: number }) => void) | undefined;
    let hints: string[] = [];
    const app = mount({
      voice: {
        supported: true, live: true, description: "Ctrl+R で話す",
        start(onUpdate, h) { push = onUpdate; hints = h ?? []; },
        stop: async () => "次の一手", cancel() {},
      },
    });
    await app.type("\x12");
    expect(app.frame()).toContain("聞いています");
    expect(hints).toContain("和集合");
    push!({ text: "次の", level: -20 });
    await tick(50);
    expect(app.frame()).toContain("次の");
    expect(app.frame()).toContain("▇");
    await tick(700);
    await app.type("\x12");
    await tick(150);
    expect(app.frame()).toContain("音声: 「次の一手」");
    expect(app.frame()).toContain("一手 2/11");
    app.unmount();
  });

  it("聞いている途中で補助コマンドが止まったら、理由をすぐ出す。押した直後の二重押しは無視する", async () => {
    let push: ((u: { text: string; ended?: string }) => void) | undefined;
    let stops = 0;
    const app = mount({ voice: { supported: true, live: true, description: "Ctrl+R", start(onUpdate) { push = onUpdate; }, stop: async () => { stops++; return "x"; }, cancel() {} } }, 130);
    await app.type("\x12");
    await app.type("\x12"); // 直後の二重押し
    expect(stops).toBe(0);
    expect(app.frame()).toContain("マイクを準備中");
    push!({ text: "", ended: "マイクが使えません" });
    await tick(50);
    expect(app.frame()).toContain("マイクが使えません");
    app.unmount();
  });

  it("Ctrl+R を押しっぱなし（キーリピート）なら録音を続け、離すと止める。案内は会話に積もらない", async () => {
    let starts = 0;
    let stops = 0;
    const app = mount({ voice: { supported: true, live: true, description: "Ctrl+R", start() { starts++; }, stop: async () => { stops++; return "次の一手"; }, cancel() {} } }, 130);
    // 押した直後から、キーリピートで 50ms ごとに 1 秒間届く
    app.stdin.write("\x12");
    for (let i = 0; i < 20; i++) {
      await tick(50);
      app.stdin.write("\x12");
    }
    expect(starts).toBe(1);
    expect(stops).toBe(0);
    // 離す（届かなくなる）と止まる
    await tick(600);
    expect(stops).toBe(1);
    expect(app.frame()).toContain("一手 2/11");
    expect(app.frame().match(/録音していません/g)).toBeNull();
    app.unmount();
  });

  it("音声の質問は外部に送る前に入力欄で確かめ、Enter で送る", async () => {
    const app = mount({ voice: { supported: true, description: "Ctrl+R", start() {}, stop: async () => "ここは何を証明しているの", cancel() {} } }, 130);
    await app.type("\x12");
    await tick(700);
    await app.type("\x12");
    await tick(150);
    expect(app.frame()).toContain("確かめて Enter");
    expect(app.frame()).toContain("一手 1/11");
    app.unmount();
  });

  it("録音の失敗（許可拒否など）でもテキストで続けられる", async () => {
    const app = mount({ voice: { supported: true, description: "Ctrl+R", start() {}, stop: async () => { throw new Error("録音できませんでした（マイクの許可が拒否されているか…）"); }, cancel() {} } }, 130);
    await app.type("\x12");
    await tick(700);
    await app.type("\x12");
    await tick(150);
    expect(app.frame()).toContain("マイクの許可が拒否");
    expect(app.frame()).toContain("テキストで続けられます");
    app.unmount();
  });

  it("移動か質問か曖昧なら聞き返す", async () => {
    const app = mount();
    await app.type("次の一手を説明して");
    await app.type("\r");
    expect(app.frame()).toContain("移動ですか");
    expect(app.frame()).toContain("[1] 次の一手へ移動する");
    expect(app.frame()).toContain("[2] いまの一手についての質問として送る");
    await app.type("1");
    expect(app.frame()).toContain("一手 2/11");
    app.unmount();
  });

  it("存在しない stepId への移動は拒否する", async () => {
    const app = mount();
    await app.type("/go ghost");
    await app.type("\r");
    expect(app.frame()).toContain("そのステップはありません");
    expect(app.frame()).toContain("一手 1/11");
    app.unmount();
  });

  it("狭い画面では、ステージの下にチューターと入力欄を出す", async () => {
    const app = mount({}, 90);
    const f = app.frame();
    expect(f).toContain("一手 1/11");
    expect(f).toContain("チューター");
    expect(f).toContain("示すことがどう変わったか");
    app.unmount();
  });
});

describe("AI の例", () => {
  it("Lean が受理した AI の例は教材ページに追加され、Tab から開ける", async () => {
    const { p, calls } = deferredProvider();
    const l = lessons()[0]!;
    const genLesson = { ...l, content: { ...l.content, id: "generated-1", title: "AI の例：テスト" }, generated: true };
    const app = mount({
      providers: [p],
      verifyGenerated: async () => ({ kind: "verified", lesson: genLesson }),
    });
    await app.type("例を見せて");
    await app.type("\r");
    calls[0]!.resolve({ answer: "例です", reading: null, reason: null, hint: null, refs: [], tex: [], lean: { code: "example : True := trivial", purpose: "p", stepNotes: [] }, suggest: null });
    await waitFor(app.frame, "Lean が受理した");
    expect(app.frame()).toContain("Lean が受理した");
    await app.type("\t");
    // 右の紹介欄に AI の例が出るまで下へ（チャットから作った教材は一覧の最後。教材が多いと画面の外から始まる）
    for (let i = 0; i < 200 && !/AI の例：テスト\s+ Lean/.test(app.frame()); i++) (app.stdin.write("\x1b[B"), await tick(15));
    await app.type("");
    expect(app.frame()).toContain("チャットから作った教材");
    await app.type("\r");
    expect(app.frame()).toContain("AI の例：テスト");
    expect(app.frame()).toContain("Lean が受理（AI 作）");
    app.unmount();
  }, 20000);
});

describe("自分で書く", () => {
  /** 学習者の 1 行目の後に、指定のゴールが残る偽の Lean */
  function fakeLean(opts: { error?: string } = {}) {
    const codes: string[] = [];
    const svc: NonNullable<Services["practice"]> = {
      status: { state: "ready", message: "準備完了", since: Date.now() },
      onStatus: () => () => {},
      restart() {},
      check: async (code) => {
        codes.push(code);
        const lines = code.split("\n");
        const head = lines.findIndex((l) => /:= by\s*$/.test(l)) + 1; // 主張の行（1 始まり）
        const g = (target: string) => ({ case: null, hyps: [{ name: "x", inaccessible: false, type: "α" }], target, pp: `x : α\n⊢ ${target}` });
        return {
          format: "lean-proof-lens/raw-extraction", formatVersion: 1, leanVersion: "4.30.0", file: "P.lean", commands: [],
          tactics: [{ kind: "Lean.Elab.Tactic.ext", start: { line: head + 1, col: 2 }, end: { line: head + 1, col: 7 }, goalsBefore: [], goalsAfter: [g("x ∈ (A ∪ B)ᶜ ↔ x ∈ Aᶜ ∩ Bᶜ")] }],
          messages: opts.error ? [{ severity: "error", pos: { line: head + 2, col: 2 }, text: opts.error }] : [{ severity: "error", pos: { line: head, col: 50 }, text: "unsolved goals" }],
          declarations: [],
        };
      },
    };
    return { svc, codes };
  }

  it("Ctrl+W で定理の主張が出て、書くと Lean が検査し、カーソルの行の時点の状態とエラーの日本語の説明が出る", async () => {
    const { svc, codes } = fakeLean({ error: "unknown identifier 'hx'" });
    const app = mount({ practice: svc });
    await app.type("\x17"); // Ctrl+W
    expect(app.frame()).toContain("自分で書く：");
    expect(app.frame()).toContain("example (A B : Set α) : (A ∪ B)ᶜ = Aᶜ ∩ Bᶜ := by");
    await app.type("ext x");
    await app.type("\r");
    await app.type("exact hx \\and ");
    await tick(800);
    expect(codes.at(-1)).toContain("  ext x\n  exact hx ∧ ");
    expect(app.frame()).toContain("✗ エラー 1 件");
    expect(app.frame()).toContain("「hx」という名前が見つかりません");
    expect(app.frame()).toContain("1 行目の後の状態（Lean の出力）");
    expect(app.frame()).toContain("⊢ x ∈ (A ∪ B)ᶜ ↔ x ∈ Aᶜ ∩ Bᶜ");
    app.unmount();
  });

  it("Ctrl+T でチューターに見てもらう（書いたコードと Lean の結果を渡す。固定ヒントなら Lean の判定から講評）", async () => {
    const { svc } = fakeLean();
    const { p, calls } = deferredProvider();
    const app = mount({ practice: svc, providers: [p, fixed()] });
    await app.type("\x17"); // Ctrl+W
    await app.type("ext x");
    await waitFor(app.frame, "△ ここまでは通っています");
    expect(app.frame()).toContain("△ ここまでは通っています");
    await app.type("\x14"); // Ctrl+T
    expect(calls.length).toBe(1);
    const req = calls[0]!.req;
    expect(req.mode).toBe("review");
    expect(req.attempt?.code).toContain("1|   ext x");
    expect(req.attempt?.status).toBe("incomplete");
    expect(req.attempt?.goals).toContain("⊢ x ∈ (A ∪ B)ᶜ ↔ x ∈ Aᶜ ∩ Bᶜ");
    // AI が失敗したら、固定の講評で続ける
    calls[0]!.reject(new Error("network"));
    await tick(100);
    expect(app.frame()).toContain("まだ示していないゴールが残っています");
    app.unmount();
  });

  it("Lean の検査が無くても書けて、判定が出ないことを示す", async () => {
    const app = mount();
    await app.type("\x17"); // Ctrl+W
    expect(app.frame()).toContain("Lean が使えません");
    app.unmount();
  });
});

describe("解説の道のり（真ん中のペインが段ごとに切り替わる）", () => {
  it("Ctrl+E で説明を頼むと、ステージが段ごとの解説になり、→ で次の段（前の状態）へ、Esc で戻る", async () => {
    const app = mount();
    await app.type("\x05"); // Ctrl+E
    await waitFor(app.frame, "解説 1/");
    expect(app.frame()).toContain("解説 1/");
    expect(app.frame()).toContain("紙の証明では");
    expect(app.frame()).toMatch(/▶\s+21 /); // この一手の行が光る
    expect(app.frame()).toContain("真ん中で解説中");
    await app.type("\x1b[C"); // →
    expect(app.frame()).toContain("解説 2/");
    expect(app.frame()).toContain("前の状態（Lean の出力）");
    await app.type("\x1b");
    expect(app.frame()).not.toContain("解説 2/");
    expect(app.frame()).toContain("示すことがどう変わったか");
    app.unmount();
  });

  it("端の案内は会話に積もらず、下の行に短く出る", async () => {
    const app = mount();
    await app.type("\x10"); // Ctrl+P（最初の手でさらに前へ）
    await app.type("\x10");
    const f = app.frame();
    expect(f.match(/これが最初の一手です/g)?.length).toBe(1);
    app.unmount();
  });

  it("AI の返答の行番号は範囲を検査してから使う", async () => {
    const { p, calls } = deferredProvider();
    const app = mount({ providers: [p] });
    await app.type("theorem の書き方を教えて");
    await app.type("\r");
    calls[0]!.resolve({
      answer: "要約", reading: null, reason: null, hint: null, refs: [], tex: [], lean: null, suggest: null,
      tour: { target: "lesson", steps: [{ title: "主張の行", explain: "名前と引数と主張", focus: { kind: "lines", start: 19, end: 19 }, tex: "(A \\cup B)^c" }] },
    });
    await tick(100);
    expect(app.frame()).toContain("解説 1/1");
    expect(app.frame()).toMatch(/▶\s+19 theorem compl_union_eq/);
    app.unmount();
  });
});

describe("教材ページと確認の質問", () => {
  it("教材ページから始まり、コースごとに並ぶ。Enter で開くと読んだ手を記録する", async () => {
    const visits: string[] = [];
    const progress = {
      all: () => ({ "de-morgan": { visited: ["dm.ext"], checks: 1, lastStepId: "dm.split" } }),
      visit: (l: string, s: string) => void visits.push(`${l}/${s}`),
      answeredCheck() {},
    };
    const r = render(<App lessons={lessons()} initialLesson={DM()} size={{ columns: 180, rows: 50 }} services={{ providers: [fixed()], progress }} startInLibrary />);
    await tick();
    const f = r.lastFrame() ?? "";
    expect(f).toContain("1. 論理と集合で Lean に慣れる");
    expect(f).toContain("3. 関数・位相・統計");
    expect(f).toContain("学ぶこと");
    expect(f).toContain("1/19 手を読んだ・確認の質問に 1 回答えた");
    r.stdin.write("\r");
    await tick();
    // 続きから（最後に開いた手 dm.split）
    expect(r.lastFrame()).toContain("一手 3/11");
    expect(visits).toContain("de-morgan/dm.split");
    r.unmount();
  });

  it("確認の質問が出たら、次の発言はその答えとしてチューターに見てもらう", async () => {
    const { p, calls } = deferredProvider();
    const app = mount({ providers: [p] });
    await app.type("なぜ ext？");
    await app.type("\r");
    calls[0]!.resolve({ answer: "要約", reading: null, reason: null, hint: null, refs: [], tex: [], lean: null, suggest: null, check: "ext x の後、何を示せばよい？" });
    await waitFor(app.frame, "確認の質問");
    expect(app.frame()).toContain("確認の質問");
    expect(app.frame()).toContain("ext x の後、何を示せばよい？");
    await app.type("x が左に属することと右に属することが同値");
    await app.type("\r");
    for (let i = 0; i < 40 && calls.length < 2; i++) await tick(50);
    expect(calls[1]!.req.mode).toBe("check");
    expect(calls[1]!.req.checkAnswer).toEqual({ question: "ext x の後、何を示せばよい？", answer: "x が左に属することと右に属することが同値" });
    app.unmount();
  });
});

describe("カリキュラム（章・節の木）", () => {
  it("章・節の木で並び、予定の節で Enter を押すと、その節の内容で教材を作る", async () => {
    // 見本のカリキュラム（公開している教材だけで組む。市販の本の章立ては git に入れない）
    const curricula = [
      {
        id: "sample",
        title: "見本：論理から集合へ",
        source: "テスト用",
        chapters: [
          {
            n: 1,
            title: "論理",
            sections: [
              { n: 1, title: "含意", lessons: ["logic-imp"], planned: [] },
              { n: 2, title: "かつ・または", lessons: ["logic-and-or"], planned: [{ id: "plan-sample-xor", title: "排他的論理和", topic: "排他的論理和の教材を作って" }] },
            ],
          },
        ],
      },
    ];
    const made: { topic: string; plan?: { planId: string; course: string } }[] = [];
    const makeLesson = async (topic: string, _p: unknown, _c: string, _o: unknown, plan?: { planId: string; course: string }) => {
      made.push({ topic, plan });
      return { ok: false as const, reason: "テスト", attempts: 1 };
    };
    const i = lessons().findIndex((l) => l.content.id === "logic-and-or");
    const r = render(<App lessons={lessons()} initialLesson={i} size={{ columns: 170, rows: 60 }} services={{ providers: [fixed()], makeLesson }} startInLibrary curricula={curricula} />);
    await tick();
    const f = r.lastFrame() ?? "";
    expect(f).toContain("第1章 論理");
    expect(f).toContain("§2 かつ・または");
    expect(f).toContain("排他的論理和（予定）");
    r.stdin.write("\x1b[B"); // かつ・または → 排他的論理和（予定）
    await tick();
    expect(r.lastFrame()).toContain("Enter でこの節の教材を作る");
    r.stdin.write("\r");
    await tick(100);
    expect(made[0]).toEqual({ topic: "排他的論理和の教材を作って", plan: { planId: "plan-sample-xor", course: "見本：論理から集合へ" } });
    r.unmount();
  });
});

describe("マウス", () => {
  it("対訳の手の行をクリックするとその手へ移り、ホイールで前後に動く", async () => {
    const { parseMouse } = await import("../src/core/mouse.ts");
    expect(parseMouse("[<0;12;5M")).toEqual({ button: "left", x: 12, y: 5, press: true });
    expect(parseMouse("[<65;1;1M")?.button).toBe("wheelDown");
    const app = mount({}, 180);
    // 「constructor」（3 手目）の行を画面から探してクリックする
    const lines = app.frame().split("\n");
    const y = lines.findIndex((l) => /^\s+3\s+constructor/.test(l)) + 1;
    expect(y).toBeGreaterThan(0);
    await app.type(`\x1b[<0;10;${y}M`);
    await app.type(`\x1b[<0;10;${y}m`);
    expect(app.frame()).toContain("一手 3/11");
    await app.type("\x1b[<65;10;10M"); // ホイールを下へ
    expect(app.frame()).toContain("一手 4/11");
    expect(app.frame()).not.toContain("[<"); // 入力欄に文字が入らない
    app.unmount();
  });

  it("教材ページでは、行をクリックして選び、もう一度クリックで開く", async () => {
    const r = render(<App lessons={lessons()} initialLesson={DM()} size={{ columns: 170, rows: 50 }} services={{ providers: [fixed()] }} startInLibrary />);
    await tick();
    const lines = (r.lastFrame() ?? "").split("\n");
    const y = lines.findIndex((l) => l.includes("命題と証明：→ と intro")) + 1;
    r.stdin.write(`\x1b[<0;6;${y}M`);
    await tick();
    expect(r.lastFrame()).toMatch(/命題と証明：→ と intro\s+Lean 検証済み/); // 右に紹介が出る
    r.stdin.write(`\x1b[<0;6;${y}M`);
    await tick();
    expect(r.lastFrame()).toContain("一手 1/2");
    r.unmount();
  });
});

describe("1 ページ 1 定理", () => {
  it("上の帯とステージは、いまの定理と、その中の何手目かを出す。Ctrl+F / Ctrl+B で次・前の定理へ", async () => {
    const app = mount();
    let f = app.frame();
    expect(f).toContain("定理 1/2");
    expect(f).toContain("一手 1/11");
    expect(f).toContain("定理 1/2：(A ∪ B)ᶜ = Aᶜ ∩ Bᶜ");
    await app.type("\x06"); // Ctrl+F
    f = app.frame();
    expect(f).toContain("定理 2/2：対の法則");
    expect(f).toContain("一手 1/8");
    expect(f).toContain("のページに移りました");
    expect(f).not.toContain("compl_union_eq"); // 前の定理の Lean は出さない
    await app.type("\x06");
    expect(app.frame()).toContain("これが最後の定理です。");
    await app.type("\x02"); // Ctrl+B
    expect(app.frame()).toContain("一手 1/11");
    // 定理の最後の手では、次のページがあることを示し、→ で次の定理へ
    for (const c of "/go 11\r") await app.type(c);
    expect(app.frame()).toContain("この定理はここまで");
    await app.type("\x1b[C");
    expect(app.frame()).toContain("定理 2/2");
    expect(app.frame()).toContain("一手 1/8");
    app.unmount();
  }, 20000);
});

describe("ページ送りとホイール", () => {
  const libApp = () => {
    const r = render(<App lessons={lessons()} initialLesson={0} size={{ columns: 170, rows: 30 }} services={{ providers: [fixed()] }} startInLibrary />);
    return { ...r, frame: () => r.lastFrame() ?? "" };
  };
  /** 教材ページの左の列で選んである行（› の付いた行）の名前 */
  const selected = (f: string) => (f.split("\n").find((l) => l.includes("›")) ?? "").split("›")[1]!.slice(0, 50).replace(/\s+/g, " ").trim();

  it("教材ページ：ホイール 1 目盛りで 3 行、Ctrl+F で 1 画面分進み、Ctrl+B で戻る", async () => {
    const a = libApp();
    await settled(a.frame);
    const start = selected(a.frame());
    a.stdin.write("\x1b[<65;10;10M"); // ホイールを下へ 1 目盛り
    await settled(a.frame);
    const byWheel = selected(a.frame());

    const b = libApp();
    await settled(b.frame);
    for (let i = 0; i < 3; i++) (b.stdin.write("\x1b[B"), await settled(b.frame));
    expect(byWheel).toBe(selected(b.frame()));
    b.unmount();

    a.stdin.write("\x1b[<64;10;10M"); // 上へ 1 目盛りで元に戻る
    await settled(a.frame);
    expect(selected(a.frame())).toBe(start);
    a.stdin.write("\x06"); // Ctrl+F
    await settled(a.frame);
    const paged = selected(a.frame());
    expect(paged).not.toBe(start);
    // ↓ で同じ行まで何回かかるか：1 画面分（30 行の画面なら 10 行より多い）
    const c = libApp();
    await settled(c.frame);
    let n = 0;
    while (n < 60 && selected(c.frame()) !== paged) (c.stdin.write("\x1b[B"), await settled(c.frame), n++);
    c.unmount();
    expect(n).toBeGreaterThan(10);
    a.stdin.write("\x02"); // Ctrl+B
    await settled(a.frame);
    expect(selected(a.frame())).toBe(start);
    a.unmount();
  }, 30000);
});

describe("定義のページ", () => {
  it("定義は、それを使う教材のすぐ下に並び、開くと紙の定義・説明・例・反例・使っている教材が出る", async () => {
    const i = lessons().findIndex((l) => l.content.id === "open-inter");
    const r = render(<App lessons={lessons()} initialLesson={i} size={{ columns: 170, rows: 70 }} services={{ providers: [fixed()] }} startInLibrary />);
    await tick();
    expect(r.lastFrame()).not.toContain("定義（用語集）");
    expect(r.lastFrame()).toMatch(/開集合 2 つの共通部分[^\n]*\n\s+📖 位相空間/); // 教材のすぐ下に、使う定義
    // 右の紹介欄に「定義：開集合」が出るまで下へ。そこで、その行をクリックして開く
    const f0 = () => r.lastFrame() ?? "";
    for (let i = 0; i < 120 && !f0().includes("定義：開集合"); i++) {
      r.stdin.write("\x1b[B");
      await settled(f0);
    }
    const lines = (r.lastFrame() ?? "").split("\n");
    const y = lines.findIndex((l) => /📖 開集合/.test(l)) + 1;
    expect(y).toBeGreaterThan(0);
    r.stdin.write(`\x1b[<0;6;${y}M`); // 選んである行をもう一度クリック → 開く
    await settled(f0);
    const f = r.lastFrame() ?? "";
    expect(f).toContain("定義：開集合");
    expect(f).toContain("紙の定義");
    expect(f).toContain("噛み砕くと");
    expect(f).toContain("反例");
    expect(f).toContain("この定義を使っている教材");
    expect(f).toContain("→ 位相：開集合 2 つの共通部分");
    r.stdin.write("\x1b"); // Esc で閉じる
    await waitFor(f0, "教材");
    await settled(f0);
    expect(r.lastFrame()).not.toContain("定義：開集合");
    r.unmount();
  });

  it("画面に入りきらない定義のページは、Ctrl+F / Ctrl+B とホイールで送る", async () => {
    const i = lessons().findIndex((l) => l.content.id === "open-inter");
    const r = render(<App lessons={lessons()} initialLesson={i} size={{ columns: 170, rows: 24 }} services={{ providers: [fixed()] }} startInLibrary />);
    await tick();
    const f0 = () => r.lastFrame() ?? "";
    for (let k = 0; k < 120 && !f0().includes("定義：開集合"); k++) (r.stdin.write("\x1b[B"), await settled(f0));
    r.stdin.write("\r"); // Enter で定義のページを開く
    await settled(f0);
    const top = r.lastFrame() ?? "";
    expect(top).toContain("紙の定義");
    expect(top).not.toContain("→ 位相：開集合 2 つの共通部分"); // 使っている教材の一覧は画面の外
    r.stdin.write("\x06"); // Ctrl+F
    await settled(f0);
    expect(r.lastFrame()).not.toContain("紙の定義");
    r.stdin.write("\x02"); // Ctrl+B
    await settled(f0);
    expect(r.lastFrame()).toContain("紙の定義");
    r.stdin.write("\x1b[<65;10;10M"); // ホイール 2 目盛りで 6 行下へ
    await settled(f0);
    r.stdin.write("\x1b[<65;10;10M");
    await settled(f0);
    expect(r.lastFrame()).toContain("→ 位相：開集合 2 つの共通部分");
    expect(r.lastFrame()).toContain("一手 1/1"); // ホイールで一手は動かさない
    r.unmount();
  }, 20000);
});

describe("読み上げ", () => {
  it("Ctrl+O で ON にし、もう一度 Ctrl+O で OFF にすると、読んでいる途中の声を止め、以後は読まない", async () => {
    const spoken: string[] = [];
    let stops = 0;
    const app = mount({ speak: (t) => void spoken.push(t), stopSpeaking: () => void stops++ });
    await app.type("\x0f"); // Ctrl+O
    expect(app.frame()).toContain("読み上げ ON");
    expect(spoken.length).toBe(1); // いまの手を読む
    await app.type("\x0f");
    expect(app.frame()).toContain("読み上げ OFF");
    expect(stops).toBe(1);
    await app.type("\x0e"); // Ctrl+N で次の手へ移っても読まない
    expect(spoken.length).toBe(1);
    app.unmount();
  });

  it("「読み上げを止めて」「読み上げオン」でも切り替えられる", async () => {
    const spoken: string[] = [];
    let stops = 0;
    const app = mount({ speak: (t) => void spoken.push(t), stopSpeaking: () => void stops++ });
    await app.type("読み上げオン");
    await app.type("\r");
    expect(app.frame()).toContain("読み上げ ON");
    await app.type("読み上げを止めて");
    await app.type("\r");
    expect(app.frame()).toContain("読み上げ OFF");
    expect(stops).toBe(1);
    // OFF のままもう一度「止めて」と言っても ON にはならない
    await app.type("読み上げを止めて");
    await app.type("\r");
    expect(app.frame()).toContain("読み上げ OFF");
    app.unmount();
  });
});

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
  it("全容から始まり、Enter でその手の下に Lean と紙の対が開く。開いたまま次の手へ移れる", async () => {
    const app = mount();
    let f = app.frame();
    expect(f).toContain("紙の証明（省略しない）"); // 全容：証明全体の対訳
    expect(f).toContain("── 全容");
    await app.type("\x0e"); // Ctrl+N：選ぶ手が移る（開かない）
    expect(app.frame()).toContain("一手 2/11");
    expect(app.frame()).toContain("── 全容");
    await app.type("\r"); // 開く
    f = app.frame();
    expect(f).toContain("── 手 2");
    expect(f).toMatch(/LEAN の状態\s+⇄ 何が変わったか/);
    expect(f).toMatch(/LEAN の言葉\s+⇄ なぜ正当か/);
    expect(f).toContain("この一手が使うもの");
    expect(f).toContain("constructor"); // 開いた下に、残りの手がそのまま続く
    expect(f).toMatch(/Lean\s+手 2\s+前 ⊢ x ∈ \(A ∪ B\)ᶜ ↔ x ∈ Aᶜ ∩ Bᶜ/); // 下の補助の行
    await app.type("\x0e"); // 開いたまま次の手へ（前の手は閉じる）
    expect(app.frame()).toContain("── 手 3");
    await app.type("一つ戻って");
    await app.type("\r");
    expect(app.frame()).toContain("一手 2/11");
    expect(app.frame()).toContain("── 手 2");
    app.unmount();
  });

  it("vim のキー：j/k で選び、l で開き、h で閉じる。gg・G で最初・最後へ", async () => {
    const app = mount();
    await app.type("j"); // 2 手目を選ぶ
    expect(app.frame()).toContain("一手 2/11");
    await app.type("l"); // 開く
    expect(app.frame()).toContain("── 手 2");
    await app.type("j");
    await app.type("l"); // 開いた中の最初の候補
    expect(app.frame()).toContain("── 手 2 › mem_compl_iff");
    await app.type("h"); // 内側を閉じる
    expect(app.frame()).toContain("── 手 2 ─");
    await app.type("h");
    expect(app.frame()).toContain("── 全容");
    await app.type("G"); // 最後の手
    expect(app.frame()).toContain("一手 11/11");
    await app.type("k");
    expect(app.frame()).toContain("一手 10/11");
    await app.type("g");
    await app.type("g"); // 最初の手
    expect(app.frame()).toContain("一手 1/11");
    app.unmount();
  });

  it("英字は操作のキー。i で入力に入ると英字も打て、Esc で操作のキーに戻る。日本語はそのまま打てる", async () => {
    const app = mount();
    await app.type("x"); // 割り当ての無い英字は打ち方を知らせる
    expect(app.frame()).toContain("英字で打つときは i");
    await app.type("i");
    await app.type("j");
    await app.type("k");
    expect(app.frame()).toContain("jk");
    expect(app.frame()).toContain("一手 1/11"); // 手は動かない
    await app.type("\x1b"); // 消して操作のキーへ
    expect(app.frame()).not.toContain("jk");
    await app.type("j");
    expect(app.frame()).toContain("一手 2/11");
    await app.type("なぜ");
    await app.type("j"); // 打ち始めたら英字も入力になる
    expect(app.frame()).toContain("なぜj");
    expect(app.frame()).toContain("一手 2/11");
    app.unmount();
  });

  it("声のチューター：Ctrl+R で会話を始め、声の文字と画面に出した式がチューター欄に出る。Esc で答えを止め、打った質問は Live に送る", async () => {
    let h: import("../src/core/liveTutor.ts").LiveHandlers | null = null;
    const calls: string[] = [];
    const session = { sendText: (t: string) => calls.push(`text:${t}`), stop: () => calls.push("stop"), close: () => calls.push("close"), speaking: false };
    const app = mount({ live: { label: "Gemini Live", open: (handlers) => ((h = handlers), session) } });
    await app.type("\x12"); // Ctrl+R
    expect(h).not.toBeNull();
    h!.onStatus("listening");
    await app.type("");
    expect(app.frame()).toContain("● 会話中");
    h!.onUser("差分商", false);
    h!.onUser("って何？", true);
    h!.onTutor("割線の傾きです。");
    await h!.runTool("show_on_screen", { markdown: "## 差分商\n平均の傾き" });
    const r = (await h!.runTool("read_current", {})) as { lesson: { id: string } };
    expect(r.lesson.id).toBe("de-morgan");
    h!.onStatus("speaking");
    await app.type("");
    const f = app.frame();
    expect(f).toContain("差分商って何？");
    expect(f).toContain("平均の傾き");
    expect(f).toContain("Gemini Live");
    await app.type("\x1b"); // Esc：答えを止める
    expect(calls).toContain("stop");
    await app.type("なぜ？");
    await app.type("\r");
    expect(calls.some((c) => c.startsWith("text:なぜ"))).toBe(true);
    await h!.runTool("go_to", { target: "next" });
    await app.type("");
    expect(app.frame()).toContain("一手 2/11");
    await app.type("\x12"); // もう一度で終える
    expect(calls).toContain("close");
    app.unmount();
  });

  it("答えを待っている AI への質問は Esc で取り消せる", async () => {
    const { p, calls } = deferredProvider();
    const app = mount({ providers: [p] });
    await app.type("ここ、何を証明してる？");
    await app.type("\r");
    expect(app.frame()).toContain("考えています");
    await app.type("\x1b");
    expect(app.frame()).toContain("質問を取り消しました。");
    expect(app.frame()).not.toContain("考えています");
    calls[0]!.resolve({ answer: "遅れて届いた答え", reading: "", reason: "", hint: "", tex: [], refs: [], suggest: null, tour: null, lean: null, check: null } as never);
    await app.type("");
    expect(app.frame()).not.toContain("遅れて届いた答え");
    app.unmount();
  });

  it("開いた中の補題でさらに開くと入れ子になる。Esc / ← で内側から閉じ、Backspace で全部閉じる", async () => {
    const app = mount();
    await app.type("\x1b[B"); // 2 手目を選ぶ（いまの手も移る）
    expect(app.frame()).toContain("一手 2/11");
    await app.type("\r");
    expect(app.frame()).toContain("── 手 2");
    await app.type("\x1b[B"); // 開いた中の最初の候補（mem_compl_iff）
    await app.type("\r");
    expect(app.frame()).toContain("── 手 2 › mem_compl_iff");
    expect(app.frame()).toContain("#check");
    await app.type("\x1b"); // Esc：内側を閉じる
    expect(app.frame()).toContain("── 手 2 ─");
    await app.type("\x1b[D"); // ←：手も閉じる
    expect(app.frame()).toContain("── 全容");
    await app.type("\r");
    await app.type("\x1b[B");
    await app.type("\r");
    expect(app.frame()).toContain("── 手 2 › mem_compl_iff");
    await app.type("\x7f"); // Backspace：全部閉じる
    expect(app.frame()).toContain("── 全容");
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
    expect(f).toContain("紙の証明（省略しない）");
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
    expect(app.frame()).toContain("紙の証明（省略しない）");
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
  it("教材ページの分野とコースは開閉できる。最初は選んでいる教材の分野とコースだけが開いている", async () => {
    const r = render(<App lessons={lessons()} initialLesson={DM()} size={{ columns: 180, rows: 50 }} services={{ providers: [fixed()] }} startInLibrary />);
    const f0 = () => r.lastFrame() ?? "";
    const type = async (s: string) => (r.stdin.write(s), await settled(f0));
    await settled(f0);
    expect(f0()).toContain("ド・モルガンの法則");
    expect(f0()).toMatch(/▸ .*統計学/); // ほかの分野は閉じている
    expect(f0()).not.toContain("ウィシャート");
    await type("h"); // 教材から：そのコースを閉じて見出しへ
    expect(f0()).toMatch(/› +▸ 論理と集合で Lean に慣れる/);
    expect(f0()).not.toMatch(/^.{0,12}[○▶✓] ド・モルガンの法則/m); // 左の列から消えた（右の欄には中の教材の一覧が出る）
    await type("l"); // 開く
    expect(f0()).toContain("ド・モルガンの法則");
    await type("G"); // 一番下の見出しへ
    await type("\r"); // Enter で開く
    expect(f0()).toMatch(/› +▾/);
    r.unmount();
  });

  it("教材ページから始まり、分野とコースごとに並ぶ。Enter で開くと読んだ手を記録する", async () => {
    const visits: string[] = [];
    const progress = {
      all: () => ({ "de-morgan": { visited: ["dm.ext"], checks: 1, lastStepId: "dm.split" } }),
      visit: (l: string, s: string) => void visits.push(`${l}/${s}`),
      answeredCheck() {},
    };
    const r = render(<App lessons={lessons()} initialLesson={DM()} size={{ columns: 180, rows: 50 }} services={{ providers: [fixed()], progress }} startInLibrary />);
    const f0 = () => r.lastFrame() ?? "";
    await settled(f0);
    const f = f0();
    // 分野（学問のカテゴリ）→ コース → 教材の順に並ぶ
    expect(f).toMatch(/ 集合と位相 [^\n]*\n\s+▾ 論理と集合で Lean に慣れる/);

    expect(f).toContain("学ぶこと");
    expect(f).toContain("1/19 手を読んだ・確認の質問に 1 回答えた");
    r.stdin.write("\r");
    await settled(f0);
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
  it("全容の手の行をクリックして選び、もう一度クリックで開く。ホイールで選ぶ行が動く", async () => {
    const { parseMouse } = await import("../src/core/mouse.ts");
    expect(parseMouse("[<0;12;5M")).toEqual({ button: "left", x: 12, y: 5, press: true });
    expect(parseMouse("[<65;1;1M")?.button).toBe("wheelDown");
    const app = mount({}, 180);
    await app.type("\x1b[<65;10;10M"); // ホイールを下へ
    expect(app.frame()).toContain("一手 2/11");
    // 「constructor」（3 手目）の行を画面から探してクリックする
    const y = app.frame().split("\n").findIndex((l) => /^\s+3\s+constructor/.test(l)) + 1;
    expect(y).toBeGreaterThan(0);
    await app.type(`\x1b[<0;10;${y}M`);
    await app.type(`\x1b[<0;10;${y}m`);
    expect(app.frame()).toContain("一手 3/11");
    expect(app.frame()).toContain("── 全容");
    await app.type(`\x1b[<0;10;${y}M`); // もう一度で開く
    expect(app.frame()).toContain("── 手 3");
    expect(app.frame()).not.toContain("[<"); // 入力欄に文字が入らない
    app.unmount();
  });

  it("教材ページでは、行をクリックして選び、もう一度クリックで開く", async () => {
    const r = render(<App lessons={lessons()} initialLesson={DM()} size={{ columns: 170, rows: 50 }} services={{ providers: [fixed()] }} startInLibrary />);
    const f0 = () => r.lastFrame() ?? "";
    await settled(f0);
    const lines = f0().split("\n");
    const y = lines.findIndex((l) => l.includes("命題と証明：→ と intro")) + 1;
    r.stdin.write(`\x1b[<0;6;${y}M`);
    await settled(f0);
    expect(r.lastFrame()).toMatch(/命題と証明：→ と intro\s+Lean 検証済み/); // 右に紹介が出る
    r.stdin.write(`\x1b[<0;6;${y}M`);
    await settled(f0);
    expect(r.lastFrame()).toContain("一手 1/2");
    r.unmount();
  });
});

describe("1 ページ 1 定理", () => {
  it("上の帯は、いまの定理と、その中の何手目かを出す。Ctrl+F / Ctrl+B で次・前の定理へ", async () => {
    const app = mount();
    let f = app.frame();
    expect(f).toMatch(/定理 1\/2\s+●+\s+一手 1\/11\s+定理：\(A ∪ B\)ᶜ = Aᶜ ∩ Bᶜ/);
    await app.type("\x06"); // Ctrl+F
    f = app.frame();
    expect(f).toMatch(/定理 2\/2[^\n]*定理：対の法則/);
    expect(f).toContain("一手 1/8");
    expect(f).toContain("のページに移りました");
    await app.type("\x06");
    expect(app.frame()).toContain("これが最後の定理です。");
    await app.type("\x02"); // Ctrl+B
    expect(app.frame()).toContain("一手 1/11");
    // 定理の最後の手から次へ進むと、次の定理の最初の手へ
    for (const c of "/go 11\r") await app.type(c);
    await app.type("\x0e"); // Ctrl+N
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
    a.stdin.write("\x02"); // Ctrl+B：一番上（最初の分野の見出し）まで戻る
    await settled(a.frame);
    expect(selected(a.frame())).toMatch(/^▾ 集合と位相/);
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
    expect(f).toMatch(/── 手 1 › 開集合/); // その定義を使う手を開き、その中の定義も開いた形
    expect(f).toContain("紙の定義");
    expect(f).toContain("噛み砕くと");
    expect(f).toContain("反例");
    r.stdin.write("\x1b"); // Esc で定義を閉じる
    await waitFor(f0, "── 手 1 ─");
    await settled(f0);
    expect(r.lastFrame()).not.toContain("› 開集合");
    r.unmount();
  });

  it("定義から、Lean の #print に出てくる名前へさらに開ける（道筋が伸び、Esc で内側から閉じる）", async () => {
    const asked: string[] = [];
    const inspect = async (n: string) => {
      asked.push(n);
      if (n === "IsOpen") return { resolved: n, kind: "def" as const, check: "@IsOpen : {X : Type u_1} → [TopologicalSpace X] → Set X → Prop", print: "def IsOpen.{u} : {X : Type u} → [TopologicalSpace X] → Set X → Prop :=\nfun {X} [TopologicalSpace X] => TopologicalSpace.IsOpen" };
      return { resolved: n, kind: "class" as const, check: `${n} : Type u → Type u`, print: `class ${n}.{u} (X : Type u) : Type u\nfields:\n  ${n}.IsOpen : Set X → Prop\n  ${n}.isOpen_univ : IsOpen Set.univ` };
    };
    const i = lessons().findIndex((l) => l.content.id === "open-inter");
    const r = render(<App lessons={lessons()} initialLesson={i} size={{ columns: 170, rows: 50 }} services={{ providers: [fixed()], inspect }} />);
    const f0 = () => r.lastFrame() ?? "";
    await settled(f0);
    r.stdin.write("\r"); // 1 手目を開く
    await settled(f0);
    // 「開集合」（IsOpen）の候補まで下りて開く
    for (let k = 0; k < 10 && !/›\s+定義\s+IsOpen/.test(f0()); k++) (r.stdin.write("\x1b[B"), await settled(f0));
    r.stdin.write("\r");
    await waitFor(f0, "TopologicalSpace.IsOpen");
    await settled(f0);
    expect(asked).toContain("IsOpen");
    expect(f0()).toContain("── 手 1 › 開集合");
    // #print に出てくる TopologicalSpace（位相空間）を開く
    for (let k = 0; k < 12 && !/›\s+定義\s+TopologicalSpace/.test(f0()); k++) (r.stdin.write("\x1b[B"), await settled(f0));
    r.stdin.write("\r");
    await waitFor(f0, "── 手 1 › 開集合 › 位相空間");
    await settled(f0);
    expect(f0()).toContain("── 手 1 › 開集合 › 位相空間");
    expect(asked).toContain("TopologicalSpace");
    r.stdin.write("\x1b");
    await settled(f0);
    expect(f0()).toContain("── 手 1 › 開集合 ─");
    r.stdin.write("\x1b");
    await settled(f0);
    expect(f0()).toContain("── 手 1 ─");
    r.unmount();
  }, 20000);

});

describe("別の教材へ移って戻る", () => {
  it("開いた定義の「この定義を使う教材」から別の教材へ移ると、Esc で元の教材の元の形に戻る", async () => {
    const i = lessons().findIndex((l) => l.content.id === "open-inter");
    const r = render(<App lessons={lessons()} initialLesson={i} size={{ columns: 170, rows: 60 }} services={{ providers: [fixed()] }} />);
    const f0 = () => r.lastFrame() ?? "";
    await settled(f0);
    r.stdin.write("\r"); // 1 手目を開く
    await settled(f0);
    for (let k = 0; k < 10 && !/›\s+定義\s+IsOpen/.test(f0()); k++) (r.stdin.write("\x1b[B"), await settled(f0));
    r.stdin.write("\r"); // 開集合を開く
    await settled(f0);
    expect(f0()).toContain("── 手 1 › 開集合");
    for (let k = 0; k < 20 && !/›\s+教材[^\n]*開集合の和/.test(f0()); k++) (r.stdin.write("\x1b[B"), await settled(f0));
    r.stdin.write("\r"); // 別の教材へ
    await settled(f0);
    expect(f0()).toMatch(/^位相：開集合の和は開集合/);
    expect(f0()).toContain("← Esc で「位相：開集合 2 つの共通部分」に戻る");
    r.stdin.write("\x1b"); // Esc で戻る
    await settled(f0);
    expect(f0()).toMatch(/^位相：開集合 2 つの共通部分/);
    expect(f0()).toContain("── 手 1 › 開集合"); // 開いていた形も戻る
    expect(f0()).toContain("に戻りました");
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

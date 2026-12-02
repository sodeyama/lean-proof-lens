# Lean Proof Lens ガイド

[English](guide.md) | 日本語 · [← README](../README.ja.md)

Lean 4 の証明を一手ずつ、紙の証明（数式・図・日本語）と対応させて読むための学習ツール。
目標は AI に証明を書かせることではなく、学習者が「この Lean の一手は、紙の証明で何をしているか」を自分で説明できるようになること。

いまは **ターミナルで動く TUI** が本体。Web 版は、同じ `src/core` を使う前提で層を分けてあり、API サーバー（`npm run serve`）だけがある。

基本は「声とチャットで質問する → チューターが左のレンズ（最初に全容、開いた手の数式・Lean・状態の変化）で説明する → 確認の質問で自分の言葉にする」。

```
ド・モルガンの法則  Lean 検証済み  定理 1/2  ●●●●●●●●●●●  一手 5/11   定理：(A ∪ B)ᶜ = Aᶜ ∩ Bᶜ
 定理 1/2  (A ∪ B)ᶜ = Aᶜ ∩ Bᶜ                                       │ チューター  AI（claude）
     LEAN                        │ 紙の証明（省略しない）            │ あなた  なんでゴールが二つに増えるの？
  4    · intro h                 │ （→）x ∈ (A ∪ B)ᶜ を仮定する      │ AI（claude）  「かつ」は両方示すので…
› 5 ▾    constructor             │ 「かつ」を二つのゴールに分ける    │ ┌ 確認の質問
  ▎ LEAN の状態                ⇄ 何が変わったか                     │ │ 最初のゴールは h のどこを使えば示せる？
  ▎ 前 ⊢ ¬x ∈ A ∧ ¬x ∈ B         ゴールが x ∉ A と x ∉ B の二つに   │ └ 声か文字で答えると、チューターが見る
  ▎ 後 ⊢ ¬x ∈ A  ⊢ ¬x ∈ B
  ▎ この一手が使うもの         ⇄ 紙では
  ▎  タクティク  constructor   ⇄ ゴールを部品に分ける
  6      · intro hA              │ x ∉ A：x ∈ A なら h に反する
── 手 5 ─────────────────────────────────────────────────────────
```

## セットアップ

動作を確かめているのは macOS（Apple Silicon）。音声入力は macOS だけ。ほかの機能は Linux でも動く想定（未確認）。

| 要るもの | 用途 | 入れ方 |
| --- | --- | --- |
| Node.js 20 以上 | アプリ本体 | <https://nodejs.org/> か `brew install node` |
| git | 取得 | `xcode-select --install`（macOS） |
| [elan](https://github.com/leanprover/elan)（Lean のツールチェーン管理） | 自分で書く練習の検査・教材の検証・AI の例の検証 | `curl https://raw.githubusercontent.com/leanprover/elan/master/elan-init.sh -sSf \| sh` |
| [terminal-math](https://github.com/sodeyama/terminal-math)（`tmath`）※任意 | 数式を TeX の組版で画像にする | 下の「terminal-math を入れる」 |
| `claude`（Claude Code）か `codex`（Codex CLI）※任意 | AI のチューター・教材づくり | 各社の手順で入れて、自分でログインする（下の「AI のチューターと各社の規約」） |
| Xcode のコマンドラインツール（`swiftc`）※任意 | 端末内の音声認識（macOS） | `xcode-select --install` |

### 1. アプリを入れる

```sh
git clone https://github.com/sodeyama/lean-proof-lens.git
cd lean-proof-lens
npm install
npm link                     # 起動コマンド plens を入れる（PATH の通った npm の bin に入る）
plens --help
```

`npm link` を使わないときは、リポジトリの中で `npm start`（`npm start -- de-morgan` のように教材を指定）でも起動できる。
`content/generated/*.proof.json`（Lean のビルドから抽出した証明データ）はリポジトリに入っているので、教材を読むだけなら次の Lean の準備がなくても起動できる。

### 2. Lean と Mathlib を用意する（練習・検証を使うとき）

```sh
cd lean
lake exe cache get           # Mathlib のビルド済みファイルを取得（数 GB。初回のみ）
lake build                   # 教材の Lean をビルド
cd ..
```

Lean の版は `lean/lean-toolchain`（Lean 4.30.0）と `lean/lake-manifest.json`（Mathlib v4.30.0）で固定している。elan が自動で合う版を入れる。

### 3. terminal-math を入れる（数式を画像で出すとき・任意）

`tmath` は Markdown と LaTeX を画像に組版する同じ作者の CLI。Rust で書かれていて、TeX・ブラウザ・ネットワークを使わない。
入れると、定理・紙の証明・チューターの返答の数式を組版した画像で出す。入れなくても数式は Unicode の文字で出る。

1. Rust のツールチェーンを入れる（<https://rustup.rs>）。インストーラーがソースからビルドするため。
2. `tmath` を入れる（`~/.local/share/tmath` に本体、`~/.local/bin` に起動用のスクリプトを置く。シェルの設定ファイルや PATH は書き換えない）。

   ```sh
   curl -fsSL https://raw.githubusercontent.com/sodeyama/terminal-math/main/scripts/install.sh | bash
   # 中身を見てから実行したいときは、取得してから
   #   git clone https://github.com/sodeyama/terminal-math.git && bash terminal-math/scripts/install.sh
   ```

3. 確かめる。`~/.local/bin` が PATH に無ければ、インストーラーが表示するコマンドで足す。

   ```sh
   tmath --version              # 0.4.0 以上（plens は tmath mod-render を使う）
   tmath diagnose               # 端末・起動スクリプト・tmux の画像の通り道を検査する
   ```

4. 端末は Kitty グラフィックスの Unicode プレースホルダを描けるもの（Ghostty・kitty・WezTerm・herdr。動作を確かめたのは Ghostty と herdr）。
   tmux の中で使うときは `tmux set-option -g allow-passthrough on`（`~/.tmux.conf` に書いておく）。
5. 更新は同じインストールのコマンドをもう一度実行する。場所が違うときは `LPL_TMATH_BIN` で指定する。

起動時のチューター欄に「数式は tmath で組版した画像」と出れば有効。うまく出ないときは `LPL_MATH_IMAGES=0` で文字に戻せる。

### 4. 起動する

```sh
plens                        # 教材ページから始まる
plens de-morgan              # 教材の ID（または番号）を指定すると、その教材の学習画面から
plens --gemini               # Gemini を使う：声のチューター（Ctrl+R）と読み上げ（下の「声のチューター（Gemini Live）」）
plens --lang en              # 英語版の教材で（画面の案内は日本語のまま）
```

起動したら `?` で操作の一覧。終了は `Ctrl+C`。

### AI のチューターと各社の規約

AI のチューターは、利用者が自分の Mac に入れて自分でログインした `claude`（Anthropic の Claude Code）か `codex`（OpenAI の Codex CLI）を、
子プロセスとして呼ぶだけ（`claude -p` / `codex exec`。どちらも各社が公開している非対話のモード）。
このアプリは各社のログイン画面を出さず、認証情報（トークン・API キー）を読まず、保存も中継もしない。CLI に手を加えず、同梱もしない。
使った分は、それぞれの利用者の契約（サブスクリプションの使用上限か API の料金）に計上される。AI を使わない固定ヒント（`LPL_TUTOR=fixed`）だけでも動く。

各社の規約で確かめたこと（2026-12-01 時点。規約は変わるので、使う前に各社の最新の文書を確かめること）：

- **Anthropic（Claude Code）**：利用者が自分のサブスクリプションで、手を加えていない Claude Code にログインして使うことは妨げられない
  （[Legal and compliance](https://code.claude.com/docs/en/legal-and-compliance)「Nor does it prevent an end user from signing in to the unmodified Claude Code binary with their own Claude subscription」）。
  `claude -p` はスクリプト用の CLI として案内されている（[Run Claude Code programmatically](https://code.claude.com/docs/en/headless)）。
  一方で、第三者の開発者が自分の製品で claude.ai のログインを提供したり、利用者の代わりにサブスクリプションの資格情報で要求を中継したりすることは認められておらず、
  製品を作る開発者は API キーを使うよう求められている（同ページ）。Pro・Max・Ultra の使用上限は「通常の個人の利用」を前提にしている（同ページ）。
  このアプリは、ログインの提供・資格情報の中継をせず、利用者自身の CLI を利用者の手元で呼ぶ形にとどめている。
  サブスクリプションの扱いに迷う使い方（他人に使わせる・常時大量に回すなど）をするなら、`ANTHROPIC_API_KEY`（Claude Console の API キー）で `claude` を動かす。
- **OpenAI（Codex CLI）**：`codex exec` は保存済みの CLI の認証をそのまま使う。自動化には API キーが既定として勧められている
  （[Non-interactive mode](https://learn.chatgpt.com/docs/non-interactive-mode)「API keys are the right default for automation」）。
  ChatGPT のプランでの利用は、オープンソースの事業・手元で動く個人の事業などで使える（[Sign in with ChatGPT](https://developers.openai.com/cookbook/articles/sign-in-with-chatgpt)「ChatGPT plan usage is available to open-source projects, personal projects that run locally, and selected private apps.」）。
  有料のアプリや、他所でホストするアプリは事前の手続きが要る（同ページ）。Codex CLI 自体は Apache-2.0。
- アカウントを共有しない。チューターに送る内容（質問・選択中の手の Lean と状態・教材の説明・直前のやり取り）は、各社の規約と利用ポリシーに従って処理される。
- このアプリは非公式のもので、Anthropic・OpenAI とは関係がない。「Claude Code」「Codex」はそれぞれの会社の製品名で、このアプリの名前には使っていない。
- 将来 Web 版などで他人に AI を使わせる形（ホスト型）にするなら、Anthropic は API キーが必須、OpenAI は申請が要るなど条件が変わる。

### 画面と操作

起動するとまず **教材ページ**（コースごとの教材・進み具合・「次はこれ」）。`Enter` で開くと **学習画面**：
左 2/3 が **レンズ**（最初に全容、開いたところはその場で広がる）、右 1/3 に **チューター** が常に出る（会話・確認の質問・入力欄）。
幅 100 桁未満では、レンズの下にチューターを出す。入力欄はいつでも打てる（閲覧モードは無い）。

レンズは、最初に **全容**（定理の主張と、証明全体の対訳。左に Lean、右に紙の証明）を出す。
行を選んで開くと、他の行はそのまま、その行の下に中身が「ぱかっ」と開く（行が増える）。開いた中身も、左に Lean・右に紙を、同じ高さの対で並べる（Lean 側は青み、紙側は生成りの地のカード）。

- **一手を開く**：左に Lean の状態の前後と Lean の言葉、右に何が変わったか・なぜ正当か。その下に、この一手が使う補題・定義・仮定・タクティクを、左に Lean の名前・右に紙の意味で並べる。
- **補題・定義を開く**：左に常駐の Lean に `#check`・`#print` で聞いた本物の主張・定義、右に紙の定義・噛み砕いた説明・例・反例。
- そこに出てくる名前を、さらに何段でも開ける（段ごとに左の帯の色が 黄 → 緑 → 桃 → 水色）。前の手で作った仮定からは、その手へ移って開く。

開ける手は 1 つだけ（別の手を開くと前の手は閉じる）。下の罫線に、開いている道筋（「手 2 › Iio_union_right › Set.Iio」など）を出す。
いちばん下の 1 行は補助で、いまの手の Lean の状態の前後だけを出す。
1 ページに 1 つの定理を出す。定理が複数ある教材では、上の帯に「定理 2/3」と出し、手の番号はその定理の中で数える。

| 操作 | キー・入力 |
| --- | --- |
| キーの基本 | vim と同じ形。入力欄が空のとき、英字は操作のキー（`h` `j` `k` `l` で動く、`gg` で最初・`G` で最後）。矢印と `Ctrl` のキーもそのまま使える。英字で打つときは `i`（または `a`）、コマンドは `/` で打ち始め、`Esc` で操作のキーに戻る。日本語（IME）はそのまま打てる |
| 質問する | 声（`Ctrl+R`）か、打って `Enter`。「次の一手」「一つ戻って」「図を強調して」は操作として、ほかは質問として扱う |
| 声で会話する | Gemini の鍵があるとき（`plens --gemini`）：`Ctrl+R` で声のチューター（Gemini Live）との会話を始めて、もう一度で終える。話しかけると答えの声が止まり、`Esc` でも止まる。会話中に打った質問も声で答える。下の「声のチューター（Gemini Live）」 |
| 話す（鍵が無いとき） | `Ctrl+R` を押したまま話して離す（キーリピートが途切れたら離したと見なす）。1 回だけ押すと、黙ると自動で止まる。話している途中の文字が入力欄に流れる。操作はすぐ実行、質問は確かめて `Enter`（外部の AI に送るため） |
| 開く・閉じる | 入力欄が空のとき `j` `k`（`↑` `↓`）で選び（開いた中の行も）、`l` か `Enter`（`→`）で開く（開いていれば閉じる）、`h`（`←`）か `Esc` で内側から閉じる、`gg` `G` で最初・最後の行、`Backspace` で全部閉じる（解説中の `l` `h` は段の移動） |
| 次 / 前の一手 | `Ctrl+N` / `Ctrl+P`、または「次の一手」「一つ戻って」。手を開いていれば、新しい手を開く |
| 次 / 前の定理 | 学習画面で `Ctrl+F` / `Ctrl+B`。`/go 3` はいまの定理の 3 手目 |
| この一手を説明して | `Ctrl+E`（ステージで段ごとに説明し、最後に確認の質問） |
| 自分で書く | `Ctrl+W`（ステージが練習の画面になる）。書いたものを見てもらう `Ctrl+T` |
| 確認の質問に答える | 確認の質問が出ている間の次の発言は、その答えとしてチューターが見る（採点はせず、ずれを指摘）。`Esc` でとばす |
| 教材を作る | 「〇〇の教材を作って」と話す・打つ（下の「チャットから教材を作る」） |
| 教材ページ | `Tab`（`j` `k`（`↑` `↓`）で選び、`l` か `Enter` で続きから開く。`gg` `G` で最初・最後。`Ctrl+F` / `Ctrl+B` で 1 画面分送る／戻す） |
| 読み上げ | `Ctrl+O` で ON / OFF（OFF にすると読んでいる途中の声も止める）。「読み上げを止めて」「読み上げオン」、`/speak on` `/speak off` でも。ON の間は手を移るたび、解説の段ごと、返答を読む |
| 止める | `Esc`：会話の答えを止める・答えを待っている質問（claude・codex）を取り消す |
| 閉じる | `Esc`：入力を消す → 解説を閉じる → 開いたものを内側から閉じる → 確認の質問をとばす → 書くのをやめる |
| マウス | レンズの行をクリックで選び、もう一度で開く（開いていれば閉じる）。ホイールで選ぶ行を動かす（教材ページでは 3 行ずつ）。オンの間、文字の選択は Option（端末によっては Shift）を押しながらドラッグ。`LPL_MOUSE=0` で切る |
| その他 | `?`（入力欄が空のとき）操作一覧、`Ctrl+G` 移動の提案に従う、`/tutor claude` `/go 3` `/diagram outside`、`Ctrl+C` 終了 |

### 定義

教材ページでは、各教材のすぐ下に、その教材で使う定義を 📖 で並べる（例：「開集合 2 つの共通部分」の下に 位相空間・開集合）。
選ぶと右に紙の定義が出て、`Enter`（またはもう一度クリック）で、その教材でその定義を使う最初の手を開き、その中の定義も開いた形で出す（紙の定義・噛み砕いた説明・例と反例・Lean の定義・この定義を使う教材。`Esc` で閉じる）。
レンズでは、開いた手の「この一手が使うもの」に定義が並ぶので、そこからも開ける。定義の文は `src/core/definitions.ts` に、標準的な数学の内容として一から書いている。

### チャットから教材を作る

「偶数どうしの和は偶数、の教材を作って」のように頼むと、チューター（claude か codex）が教材の案（定理・Lean・一手ごとの説明・確認の質問）を作り、
常駐の Lean で検証する。受理されなければ Lean のエラーを渡して作り直させ（最大 3 回）、受理されたものだけを教材ページの「チャットから作った教材」に足す。
作った教材は手元（`~/.local/share/lean-proof-lens/generated/`、`LPL_DATA_DIR` で変更可）に保存し、次回も読み込む。公開リポジトリには入れない。
ゴールと仮定は Lean の出力、説明と数式は「AI の説明・未検証」と表示する。

### 学習の記録

読んだ手・確認の質問に答えた回数・最後に開いた手だけを、手元の `~/.local/share/lean-proof-lens/progress.json` に残す（会話の中身は残さない）。
教材ページの進み具合と「続きから開く」に使う。

### 解説の道のり（真ん中のペインで教える）

チューターの説明は、右の欄に長文で出すのではなく、2〜6 段の「解説の道のり」に分けて真ん中のペインで見せる。
段ごとに、見るべき Lean の行が光り（同じ行の中の一部分だけを強く光らせることもある）、そのすぐ下に説明と組版した数式が出る。
前後の状態（Lean の出力）を見せる段もある。右の欄には要約と段の一覧だけを出す。

- `→` / `Enter` で次の段、`←` で前の段、`Esc` で閉じてステージに戻る。
- 読み上げ（`Ctrl+O`）が ON なら段ごとに読み、読み終えると次の段へ進む。
- 固定ヒント（AI ではない）でも、`Ctrl+E`（説明して）で教材の説明を「紙の証明では → 前の状態 → Lean の書き方 → 何が変わったか → なぜ正当か」の段にして見せる。
- AI が指した行番号・部分は、実在する範囲・文字列かを検査してから使う（無ければ行を指さない段にする）。
- 「これが最後の一手です」などの案内は会話に残さず、画面の下に 3 秒だけ出す。

### 自分で書く（練習）

`Ctrl+W`（または「自分で書く」と入力）で、ステージが練習の画面になる。
いま開いている定理の主張（名前は `example` に替える）の下に、自分で証明を書く。

- 打つのをやめて 0.6 秒で、常駐の Lean が検査する（`Ctrl+S` ですぐ検査）。エラーの行に ✗、判定（✓ 受理 / △ ゴールが残る / ✗ エラー）を出す。
- カーソルの行の時点の状態（仮定と ⊢ のゴール。Lean の出力）を下に出す。教材のどの手の前と同じ状態かも、固定の照合で示す。
- よくあるエラーは、固定の日本語の説明（AI ではない）を Lean の原文と並べて出す。
- `Ctrl+T`（または「書いたのを見て」）で、書いたコード・Lean の判定とメッセージ・カーソルの行の状態をチューターに渡して見てもらう（mode: review）。
  AI は、何をしているかの説明・Lean のメッセージを根拠にした誤りの指摘・直す方向のヒント一つを返し、完成したコードは出さない。
  固定ヒントのチューターでは、Lean の判定と教材の照合だけから講評を作る。書いている間に入力欄から質問すると、書いたものも一緒に渡す。
- 記号は VS Code の Lean と同じく `\in`→∈、`\and`→∧、`\or`→∨、`\not`→¬、`\to`→→、`\iff`→↔、`\sub`→⊆、`\cup`→∪、`\cap`→∩、`\^c`→ᶜ、`\<` `\>`→⟨ ⟩、`\.`→·、`\R`→ℝ。
- `Esc` で質問欄へ（書いた内容は残る。もう一度 `Ctrl+W` で戻る）。入力欄が空のときの `Esc` で書くのをやめる。教材ごとに下書きを覚えている（保存はしない。終了すると消える）。

**常駐の Lean**：起動と同時に `lean/Extract.lean` の `--server` を裏で動かし、Mathlib を一度だけ読み込む。以後の検査は 0.01〜2.5 秒。
読み込みは、空きメモリが十分なら数十秒、メモリが逼迫してスワップが多いと数分かかる（この Mac では約 3 分だった。スワップ 13 GB 中 11.9 GB 使用中）。
準備中も書き始められ、準備ができたらすぐ検査する。`Ctrl+L` で起動し直す。AI の例の検証も、準備ができていれば常駐の Lean を使う。
学習者のコードはファイルに書かず、標準入力で Lean に渡す。import は `import Mathlib` だけを受け付ける。

### 数式の画像（terminal-math）

`tmath` があり、端末が Kitty グラフィックスの Unicode プレースホルダを描ける（Ghostty・kitty・herdr・WezTerm）とき、
定理・TeX 断片・説明文の `$…$`・チューターの返答の数式を、`tmath mod-render` で組版した画像で出す。
起動時に全教材の数式をまとめて組版して端末に送り（仮想配置 `U=1`、画像 ID は 1〜255）、画面にはプレースホルダの文字を書くので、
ink の再描画や折り返しにそのまま乗る。tmux の中では passthrough で包む（`allow-passthrough on` が要る）。
画像にできないとき（`tmath` が無い、端末が分からない、組版に失敗した、幅に収まらない）は、今までどおり Unicode の文字で出す。
`t` で TeX の原表記にすると画像は出さない。起動時のチューター欄に、どちらで出しているかを書く。

数式の選択（左）と Lean の範囲（右）と図の領域は、どれも「いまの一手」一つを共有している。
Lean の行を選ぶと左の手と図が、左の手を移すと Lean の範囲と前後の状態が、同時に変わる。
チューターの返答は画面を動かさない（別の手についての返答には「（dm.unfold について）」と付く）。


### 図

同じ端末では、レンズの紙の側に小さな図を出す。どれも直観の例で、証明ではない（図の下にそう書く）。

- 手を開くと、教材のベン図か棒グラフに、その手で注目する領域を色付けして出す。
- 定義を開くと、その定義の図を出す（包含・補集合・像と逆像・単射と全射・ハッセ図・開集合と閉集合・開球・三角不等式・連続・ハウスドルフ・連結）。
- 名前を開くと、区間や上界の数直線を出す。
- 公開の教材はどれも、全容の定理の下に図があり、要の手にも図がある。

図は SVG で作り、`@resvg/resvg-js` で PNG にして、数式と同じ Kitty の道で送る。画像が使えない端末では、手の図は文字の図で出す。

#### 教材に図を書く

`lesson.json` の `figures` に図を並べ、定理（parts）か手（steps）の `figureIds` で参照する（定理の図は全容の主張の下、手の図はその手を開いたときに出る）。
図の中の文字は記号と英字だけにする。日本語版と英語版で同じ図を使い、説明 `caption` だけ訳す。

ほとんどの図は、種類と数値を書けば描ける（各種類の見本は `src/core/figureGallery.ts`）。

| 種類 | 描くもの |
| --- | --- |
| `venn`・`venn3` | 2 集合・3 集合のベン図（選んだ領域に色） |
| `numberline` | 数直線（端を含む・含まない区間と点） |
| `map` | 二つの集合の間の写像の矢印 |
| `hasse` | 半順序のハッセ図 |
| `balls` | 平面の球・近傍（点と線分） |
| `graph` | 状態と矢印（マルコフ連鎖など） |
| `function` | 関数のグラフ（`x^2`・`sin(2*x)` のような式で書く。面積の塗り・点・縦線） |
| `sequence` | 点列の収束（ε の帯） |
| `density` | 確率密度（正規・一様・指数・カイ二乗・ガンマ。区間の確率に色） |
| `simulation` | 種を固定した乱数の実験。標本を引いて統計量（和・平均・二乗和・最大・最小・分散）を何度も作り、理論の密度を重ねる |
| `mcmc` | メトロポリス法の連鎖（種を固定）。訪れた点のヒストグラムと、目標の密度（式で書く。正規化しなくてよい）を重ねる |
| `values` | 数表。変数に値を入れて式を計算する（差分商が 2 に近づく、など。数を手で書かない） |
| `linmap` | 2×2 行列の線形写像。格子の前後と、ベクトルの平行四辺形 |
| `bartlett` | Bartlett 分解の確かめ。種を固定して標準正規行列を QR 分解し、r_jj² のヒストグラムにカイ二乗の密度を重ねる |
| `jacobian` | 変数変換 R → RᵀR のヤコビアンを数値微分で求め、公式 2^p ∏ r_jj^(p+1−j) と並べた表 |
| `histogram` | ヒストグラム（度数か標本から） |
| `scatter` | 散布図（群の平均・直線・向きの矢印・共分散の楕円） |
| `boxplot` | 箱ひげ図 |
| `svg` | それ以外は SVG の本体を書く（色は `{blue}` などの名前。script と外部の参照は使えない） |

式は小さな計算器（`src/core/expr.ts`）で計算し、`eval` は使わない。読めない式があれば、その教材は読み込みで止まる。公開の教材の図は `scripts/gen_figures.py` で作っている。
## Gemini の声で読み上げる

数学アプリ（obsidian の教材の読み上げ）と同じ Gemini TTS（`gemini-3.8-flash-tts`、声 Charon、「落ち着いて、はっきりと」の話し方）で読み上げられる。
`Ctrl+O` で ON にすると、解説の段・チューターの返答を読む。解説では次の段を先に作っておくので、2 段目からの待ちは短い（1 段目は 4 秒ほど）。

```sh
cp .env.example .env.op      # 中身は 1Password の参照（op://…）だけ。.env.op は .gitignore 済み
# .env.op の GEMINI_API_KEY= に、自分の 1Password の項目の参照を書く
plens --gemini               # = --secrets <リポジトリ>/.env.op（起動時に op read で読む。npm run start:gemini でも同じ）
```

- **鍵は公開リポジトリに入れない**：API キーは起動時に `op read` で 1Password から読み、プロセスのメモリにだけ置く。環境変数には入れない（claude・codex・lake などの子プロセスに渡さない）。ファイル・引数・ログには書かない。
  `op run` で包まないのは、op run が出力をパイプで受けるため TUI から端末が見えなくなり、画面が崩れるから。Gemini にはヘッダー（`x-goog-api-key`）で渡し、URL に載せない。エラーの文に鍵が混じっても伏せて表示する。
- `op://` の参照（Vault・項目の名前）も公開しないため、`.env.op` は手元だけに置く。リポジトリには形だけの `.env.example` を置く。
- **コミット・push の前の検査**：`.githooks/` の pre-commit と pre-push で gitleaks を動かし、秘密が見つかれば止める。`npm install`（prepare）か `git config core.hooksPath .githooks` で有効になる。全体の検査は `npm run secrets:scan`。
- **送るもの**：読み上げる文だけ（Google の Gemini API へ）。画面のチューター欄に送り先を出す。音声は一時ファイルで再生してすぐ消す。
- 鍵が無いとき・`LPL_TTS=say` のときは macOS の say で読む（手元で処理）。声やモデルは `LPL_GEMINI_VOICE`・`LPL_GEMINI_TTS_MODEL`・`LPL_GEMINI_STYLE` で変えられる。

## 声のチューター（Gemini Live）

数学アプリのチューターと同じ Gemini Live（`gemini-3.8-live`、声 Charon）と、声でリアルタイムに会話する。

### セットアップ

要るもの：macOS、Gemini API の鍵（1Password に入れておく）、1Password の CLI（`op`）、Xcode の Command Line Tools（`swiftc`）。

1. 鍵の参照を書く（鍵の値そのものは書かない。`.env.op` は `.gitignore` 済み）。

   ```sh
   cp .env.example .env.op
   # .env.op の GEMINI_API_KEY= に、自分の 1Password の項目の参照（op://<Vault>/<項目>/credential）を書く
   ```

2. 1Password を解錠してから起動する。鍵は起動時に `op read` で読み、メモリにだけ置く。

   ```sh
   plens --gemini               # = --secrets <リポジトリ>/.env.op。npm run start:gemini でも同じ
   ```

3. 音の出入り口（`native/bin/lpl-duplex`）は、初回の起動で自動でビルドされる（数十秒）。手で作るなら `npm run build:native`。
4. `Ctrl+R` を押す。初回は、端末アプリ（Terminal・iTerm・Ghostty など）にマイクの使用の許可を求められるので許可する。後から変えるときは「システム設定 › プライバシーとセキュリティ › マイク」。
5. 動いたかの確かめ方：
   - 起動時のチューター欄に「声の会話: Gemini Live。Ctrl+R で始めて終える。」と出る。出なければ、鍵が読めていない（1Password がロック中・`.env.op` の参照違い）か、補助コマンドを作れていない。理由は同じ欄に出る。
   - `Ctrl+R` の後、チューター欄の下に「● 会話中 聞いています」と出て、話すと横の棒が動く。
   - 「この手は何をしているの？」と話すと、1〜2 秒で答え始める。

うまくいかないとき：鍵が無い・`LPL_LIVE=0` のときは、`Ctrl+R` は今までどおり押して話す音声入力になる。接続が切れたら（長い会話や通信の切断）、もう一度 `Ctrl+R` でつなぎ直す。

### 使い方

`Ctrl+R` で会話を始め、もう一度で終える。

- **テンポ**：答えは話しながら届く（質問から話し始めまで 1〜2 秒ほど）。話しかけると、その場で答えの声が止まる（割り込み）。`Esc` でも止まり、止まる前の答えの残りは鳴らさない。
- **自分で読んで答える**：Gemini に道具を渡してあり、答える前に必要なものを自分で読む。
  - `read_current`：いまの画面（教材・定理か式・手の Lean のコード・前後のゴール・紙の証明・式の部品と道筋）
  - `search_lessons`・`read_lesson`：全教材と定義集の検索と、本文・手の詳細
  - `read_definition`：定義集と、Lean・Mathlib の名前（常駐の Lean に `#check`・`#print` を問い合わせる）
  - `show_on_screen`：式や Lean のコードをチューター欄に出す（声では記号を読まない）
  - `go_to`：次・前の手、全容、別の手・教材へ画面を動かす
  - 答え方の順は、画面 → 教材の検索 → 一般の知識（教材に無いときはそう断る）。
- **音の出入り口**：`native/duplex`（Swift、`npm run build:native`。無ければ初回に自動でビルド）。macOS の音声処理でエコーを消すので、スピーカーの声をマイクが拾い直さない。マイクの許可は端末アプリに要る。
- **送るもの**：会話中は、マイクの音と、道具が読んだ画面・教材の中身を Google の Gemini API へ送る。キーはヘッダー（`x-goog-api-key`）で送り、URL に載せない。音声は保存しない。
- 鍵が無いとき、`LPL_LIVE=0` のときは、今までどおり `Ctrl+R` は押して話す音声入力。モデルと声は `LPL_LIVE_MODEL`・`LPL_LIVE_VOICE` で変えられる。

## 声と AI の設定

| 環境変数 | 意味 | 既定 |
| --- | --- | --- |
| `LPL_LANG` | `en` で英語版の教材（`lesson.en.json`）を読む。チューターも学習者の言語で答える | `ja` |
| `LPL_TUTOR` | `claude` / `codex` / `fixed`（固定ヒント） | claude があれば claude、なければ codex、なければ fixed |
| `LPL_CLAUDE_MODEL` | `claude -p --model` に渡す | claude の設定どおり |
| `LPL_CODEX_MODEL` | `codex exec -m` に渡す | codex の設定どおり |
| `LPL_CLAUDE_BIN` / `LPL_CODEX_BIN` | CLI の場所 | `claude` / `codex` |
| `LPL_TUTOR_TIMEOUT_MS` | 返答の待ち時間 | 180000 |
| `LPL_VOICE` | `whisper` にすると端末内音声認識を使わない | 端末内音声認識 |
| `LPL_MIC_NAME` | 端末内音声認識で使うマイクの名前の一部（例 `EMEET`。一覧は `native/bin/lpl-listen --list-devices`） | システムの既定の入力 |
| `LPL_VOICE_LOCALE` | 端末内音声認識の言語 | `ja-JP` |
| `LPL_MIC` | 録音デバイス（whisper のとき。ffmpeg avfoundation） | `:default` |
| `LPL_WHISPER_MODEL` | 文字起こしのモデル | `small` |
| `LPL_SAY_VOICE` | 読み上げの声（macOS の say） | `Kyoko` |
| `LPL_LEAN_SERVER` | `0` で常駐の Lean を起動しない（練習の検査が使えなくなる） | 起動する |
| `LPL_LEAN_TIMEOUT_MS` | 常駐の Lean の 1 件の検査の上限（超えたら起動し直す） | 90000 |
| `LPL_MATH_IMAGES` | `1` で端末の判定を飛ばして数式を画像に、`0` で文字に（図もこれに従う） | 対応する端末なら画像 |
| `LPL_CELL_ASPECT` | 端末の 1 マスの「幅 ÷ 高さ」。図の行数を決める | 0.5 |
| `LPL_FIGURE_FONTS` | 図に使うフォントのファイルを足す（`:` 区切り） | ヒラギノ／Noto Sans CJK と STIX Two Math（見つかれば） |
| `LPL_TMATH_BIN` | tmath の場所 | `tmath` |
| `LPL_MATH_FG` | 数式の画像の色（`#rrggbb`） | `#f0b4ff` |

- **外部に送るもの**：claude / codex を選んでいるときだけ、質問・選択中の一手の Lean コードと前後の状態・教材の説明・直前のやり取り 2 件を、それぞれの CLI 経由で Anthropic / OpenAI に送る。画面のチューター欄に送り先を常に出す。固定ヒントは何も送らない。
- **音声**：第一候補は macOS の端末内音声認識（Speech の SpeechAnalyzer）。`native/listen/listen.swift` を初回起動時に `swiftc` でビルドする（`npm run build:native` でも可）。話している途中の文字が 0.1〜0.5 秒で出る。教材の言葉を手がかりとして渡し、認識しやすい誤り（和集号→和集合、補修号→補集合 など）は `src/core/speech.ts` で直す。初回はターミナルにマイクの許可が求められる。
  補助コマンドが無いときは、録音 ffmpeg と手元の whisper（止めてからまとめて文字にする。1 回 7 秒ほど）。どちらも音声は外部に送らず、ファイルにも残さない（whisper のときの一時ファイルはすぐ消す）。
- **手元に保存する**：会話と、チャットで出た Lean の例は `~/.local/share/lean-proof-lens/chats/<起動した日時>/`（`chat.jsonl` と `examples/<番号>.lean`）に保存する（`LPL_DATA_DIR` で場所を変えられる）。音声は保存しない。各社の CLI 側には残さない（claude は `--no-session-persistence`、codex は `--ephemeral`）。
- **AI の呼び方**：`claude -p --json-schema … --tools "" --system-prompt …` と `codex exec --sandbox read-only --output-schema …`。どちらも空の一時フォルダで動かし、ツールは使わせない。返答は JSON スキーマで受け、出典の stepId と画面操作の提案を検査してから使う。
- **AI がなくても**：固定ヒント（教材に人が書いたもの。「AI ではない」と表示）と、教材・画面の同期はすべて動く。AI の呼び出しが失敗したら理由を出し、固定ヒントで続ける。
- **AI の Lean の例**：返答に Lean のコードがあれば、危ない命令（`#eval`・`IO`・`set_option`・`sorry`・独自の `axiom`、Mathlib 以外の `import` など）を拒否してから手元の Lean で処理する。受理されれば `o` で一手ずつ開ける。そのときゴールと仮定は Lean の出力で、数式と説明は「AI の説明・未検証」と表示する。AI の返答だけで「証明済み」とは扱わない。

## 教材

| 分野 | コース | ID | 内容 | Lean |
| --- | --- | --- | --- | --- |
| 集合と位相 | 論理と集合で Lean に慣れる | `logic-imp` | 命題と証明：→ と intro・exact、三段論法 | `Imp.lean` |
|  |  | `logic-and-or` | かつ・または：obtain・constructor・rcases・left/right | `AndOr.lean` |
|  |  | `intro-inter-subset` | 入口：A ∩ B ⊆ A（intro・exact・`.1`・example） | `Intro.lean` |
|  |  | `de-morgan` | (A ∪ B)ᶜ = Aᶜ ∩ Bᶜ を ext・所属の言い換え・両方向で。対の法則で排中律の使いどころ | `DeMorgan.lean` |
|  |  | `quantifiers` | ∀ と ∃：intro・h x・use・obtain | `Quant.lean` |
|  | 集合と位相の入門 | `subset-trans` | 包含の推移律：元を一つ取って運ぶ（intro・仮定を元に当てる） | `SubsetTrans.lean` |
|  |  | `set-distrib` | 分配法則 A ∩ (B ∪ C) = (A ∩ B) ∪ (A ∩ C)（ext・rintro の場合分け・Or.inl/inr） | `Distrib.lean` |
|  |  | `preimage-ops` | 逆像は ∩ と補集合を保つ（show で定義を開き Iff.rfl） | `Preimage.lean` |
|  |  | `image-mono` | 像は包含を保つ（∃ を obtain で開き、refine で証拠を出す） | `ImageMono.lean` |
|  |  | `injective-comp` | 単射の合成は単射（apply で後ろ向きに） | `InjComp.lean` |
|  |  | `open-inter` | 開集合 2 つの共通部分。`hs.inter ht` と公理 `isOpen_inter`、3 つなら 2 回 | `Topology.lean` |
|  |  | `open-union` | 開集合の和は開：公理 isOpen_sUnion を U ∪ V = ⋃{U, V} に使う。任意個の和 | `OpenUnion.lean` |
|  |  | `closed-sets` | 閉集合＝補集合が開。開集合の補集合は閉、閉集合二つの共通部分は閉（ド・モルガン） | `ClosedSets.lean` |
|  |  | `continuous-comp` | 連続写像の合成は連続（開集合の逆像を二回） | `ContComp.lean` |
|  |  | `ball-open` | 距離空間の開球は開集合（ε = r − d(y, x)、三角不等式を calc で） | `BallOpen.lean` |
| 数と式 | 等式・数・帰納法 | `rewrite-calc` | rw・calc・ring | `Rewrite.lean` |
|  |  | `even-add` | 偶数＋偶数は偶数（Even を ∃ として読む） | `EvenAdd.lean` |
|  |  | `induction-sum` | 2·(0+1+…+n) = n(n+1) を帰納法で | `InductionSum.lean` |
| 統計学 | 記述統計 | `speed-zones` | 式のページ：ゾーンの式 b_k ≤ v < b_{k+1}。境界値の行き先と、隣のゾーンが交わらないことを Lean で | `SpeedZones.lean` |
|  | 多変量解析 | `fisher-lda` | 式のページ：判別基準 J(w) の分子・分母の意味。上界（コーシー＝シュワルツ）と、w = S_W⁻¹(μ₁ − μ₀) で最大になることを Lean で | `Fisher.lean` |
|  | ベイズ統計 | `metropolis-hastings` | 式のページ：受理確率 α の各部分（π の比・q の補正・min）。0 < α ≤ 1 と詳細釣り合いを Lean で、長く回すと π に近づくことを乱数の図で | `Metropolis.lean` |
|  |  | `wishart` | ウィシャート分布の密度を部品に分けて読む（式の lens）。exp の中のトレースと、p = 1 でガンマ分布に戻ることは Lean で証明。ほかの部品は Mathlib の定義か、乱数で確かめる | `Wishart.lean` |
| 線形代数 | 線形写像 | `linear-map` | 式のページ：f(au + bv) = a f(u) + b f(v)。格子の図、f(0) = 0 と「核は和で閉じる」を Lean で | `Linear.lean` |
| 微分積分 | 微分 | `deriv-square` | 式のページ：(x²)' を差分商の極限として読む。道筋（差分商 = 2x + h → 2x）を一行ずつ Lean で、数表と割線の図。別の道（積の微分）も | `DerivSquare.lean` |
|  |  | `deriv-linear` | 式のページ：(a f + g)' = a f' + g'。例 (3x² + x)' = 6x + 1 の道筋を Lean で、差分商の数表 | `DerivLinear.lean` |
| 最適化 | 最小と最大 | `quad-min` | 式のページ：平方完成 x² − 2x = (x − 1)² − 1 ≥ −1 の道筋を Lean で | `QuadMin.lean` |
|  |  | `product-max` | 式のページ：ab = ((a+b)/2)² − ((a−b)/2)² ≤ ((a+b)/2)² の道筋を Lean で | `ProductMax.lean` |

コース 4 は、特定の本の章立てや文章に沿わず、標準的な内容を一から書いたサンプル。少しずつ足していく。

公開の教材はすべて日本語版（`lesson.json`）と英語版（`lesson.en.json`）がある。`plens --lang en` で英語版を読む。
英語版は日本語版と同じ id・stepId・TeX 断片 ID・Lean の宣言を持ち、文に日本語が残っていないことを `test/lessonLang.test.ts` で検査している。

公理の検査の結果、`compl_union_eq` は `propext, Quot.sound` だけで `Classical.choice` を使わず、`compl_inter_eq` は `by_cases` のため `Classical.choice` を使う。画面の Lean 欄の下に、定理ごとの公理を出している。

### 教材の追加方法

1. `lean/LeanProofLens/Lessons/<名前>.lean` に定理を書き、各手の前の行に `-- @step <stepId>` を付ける。印から次の印まで（または宣言の終わりまで）が一手。一手が複数行・複数タクティクでもよい。`· -- @step …` のように箇条の印と同じ行にも書ける。すべてのタクティクがどれかの印に入っている必要がある。
2. `lean/LeanProofLens.lean` に import を足し、`npm run lean:build`。
3. `content/lessons/<教材 ID>/lesson.json` を書く（英語版は同じ骨組みで `lesson.en.json`）（`course`・`learn`・`prerequisites`・`minutes` は教材ページに出る）（`src/core/types.ts` の `LessonContent`）。`parts[].decl` は定理の完全名（example なら `example@<行>`）。各 `steps[]` に stepId・TeX 断片 ID・図の領域 ID・何が変わったか／なぜ正当か／文法・固定ヒントを書く。図は `venn`（領域 `outside` `a` `b` `ab`）か `bars`（領域 `zone<i>` と `edge:<値>`）か `none`。
4. `npm run lean:extract -- --server <教材 ID>…`（常駐の Lean でまとめて。Mathlib の読み込みは 1 回）か `npm run lean:extract -- <教材 ID>` で `content/generated/<教材 ID>.proof.json` を作る。検証に失敗すると終了コード 1。
5. `npm test`。教材と Lean の stepId の過不足、存在しない TeX 断片・図の領域があれば読み込みで止まる。

### 式のページ（定理以外：式の意味を理解する教材）

教材は 2 つの形に分ける。定理を示すことが目的なら、今までどおり定理を Lean で一手ずつ証明する。式の意味を理解することが目的なら（統計・微分積分・線形代数・最適化の多く）、式のページにする。`lesson.json` に `formulas` を足し、式ごとに 1 ページにする。

式のページの主軸は**導出**、つまり作り方・定義から、その式まで式変形で導く段だ。全容には上から順に、次のものが出る。

1. 式（開いた段・選んだ部品が作る部分に色が付く）
2. 導出の段（`route`）：段の名前・確かさの印・その段で得る式を一行ずつ
3. なぜこの式か（`why`）：問いと一言の答えの目次
4. 部品の表（`factors`）

段を開くと、読む幅を絞ったカードが出る。カードの下には、定理の手と同じ操作で深く開ける「この段が使うもの」が並ぶ。関係する段・部品（`refs`）、文中の用語（用語集 `src/core/mathTerms.ts` の語が出ると自動で並び、開くと定義・説明・例・反例のカード）、Lean の手と名前だ。カードの中身は、なぜこの段が要るか → 式の変形（一行に一歩、式は別の行）→ ひとことで → 数値で確かめる → 確かさ → 関係する部品・段、の順だ。Lean で証明した段では、その下でさらに Lean の手を一つずつ開ける。問いを開くと、答え・要点（一文ずつ）・答えにつながる段が出る。

| 印（`evidence`） | 意味 | 開くと出るもの |
| --- | --- | --- |
| Lean で証明（`proved`） | 段・部品と同じことを示す Lean の定理がある（`decls`） | 段のカードと、その定理の手 |
| 数値で確認（`sampled`） | 種を固定した乱数の実験、数表、数値微分の値が式と合う | 段のカードと図・表。証明していないことの断り |
| 定義（`definition`） | Mathlib の名前（`names`）につながる | 式の読みと、`#check`・`#print` で開ける名前 |
| 説明のみ（`explained`） | 言葉だけ | 式の読みと、証明していないことの断り |

- `route[]`（導出の段、必須）：`title`（段の名前）、`expr`（得る式）、`why`（なぜこの段が要るか）、`steps`（`{ say }` と `{ eq }` を一行に一歩）、`summary`（ひとことで）、`figureIds`（数値の確かめ）、`refs`（関係する部品・段）。`tex` を書くと、その段が作る式の部分が光る。
- `why[]`（なぜこの式か、問いを 2 つ以上）：`{ q, a, points, refs }`。答えを導出の段へつなぐ。
- `factors[]`（部品）：`expr`・`tex`・`means`・`why`（一行）。`refs` で、その部品を作る段を指す。`children` で部品の中に部品を入れられる。
- `formulas[].decls` は、そのページにまとめる定理。段か部品のどれかから参照する。
- 紙の導出と Lean の証明の道は揃える。違うときは、段に合わせた小さな補題を Lean に足す。Lean で示すのが重い段（行列の分解・ヤコビアンなど）は数値で確かめる（図の部品 `bartlett`・`jacobian`・`values`・`mcmc` など）。
- 読み込みで止まるもの：導出の段が無い。段に title・why・steps・summary のどれかが無い。問いが 2 つ未満。部品に why が無い。refs の先が無い。証明の印なのに定理が無い。数値の印なのに図が無い。部品の TeX が式に無い。

見本は `wishart`（作り方から密度まで 10 段の導出。QR 分解・Bartlett 分解・変数変換のヤコビアン）と `deriv-square`（差分商から導関数まで）。教材の作り方の決まりは `.claude/skills/lesson-authoring/SKILL.md` にあり、チャットから教材を作るときも同じ決まりを使う。市販の本に沿う教材は、git に入れない `content/private/` に置く。

TeX と図と日本語は人が書いたもので、形式検証はされていない。画面でも「Lean の出力」は前後の状態だけと区別している。

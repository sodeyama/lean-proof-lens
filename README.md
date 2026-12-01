# Lean Proof Lens

Lean 4 の証明を一手ずつ、紙の証明（数式・図・日本語）と対応させて読むための学習ツール。
目標は AI に証明を書かせることではなく、学習者が「この Lean の一手は、紙の証明で何をしているか」を自分で説明できるようになること。

いまは **ターミナルで動く TUI** が本体。Web 版は、同じ `src/core` を使う前提で層を分けてあり、API サーバー（`npm run serve`）だけがある。

基本は「声とチャットで質問する → チューターが左のステージ（数式・Lean・状態の変化）で説明する → 確認の質問で自分の言葉にする」。

```
ド・モルガンの法則  Lean 検証済み  ●●●●●●●●●●●  5/19
定理  和集合の補集合は、補集合どうしの共通部分に等しい。 (A ∪ B)ᶜ = Aᶜ ∩ Bᶜ
一手 5/19  「かつ」を二つのゴールに分ける               │ チューター  AI（claude）
── 紙の証明 ───────────────────────────────           │ あなた  なんでゴールが二つに増えるの？
  x ∉ A  かつ  x ∉ B   （組版した数式の画像）            │ AI（claude）  「かつ」は両方示すので…
── Lean（DeMorgan.lean） ─────────────────           │ ┌ 確認の質問
▶ 29     constructor                                   │ │ 最初のゴールは h のどこを使えば示せる？
── 前 → 後（Lean の出力）  ゴールが 1 つから 2 つになった │ └ 声か文字で答えると、チューターが見る
  仮定  h : ¬(x ∈ A ∨ x ∈ B)                            │ ╭──────────────────────────────╮
  前 ⊢ ¬x ∈ A ∧ ¬x ∈ B（消えた）  後 ⊢ ¬x ∈ A  ⊢ ¬x ∈ B │ │ ● 聞いています…                │
```

## 起動（利用者向け）

必要なもの：Node.js 20 以上、[elan](https://github.com/leanprover/elan)（Lean のツールチェーン管理）。
任意：`claude` か `codex` の CLI（AI のチューター）、`ffmpeg` と `whisper`（音声入力、macOS）、
[terminal-math](https://github.com/sodeyama/terminal-math) の `tmath`（数式を TeX の組版で画像にする）。

```sh
npm install
cd lean && lake exe cache get && lake build && cd ..   # Mathlib の取得とビルド（初回のみ。数 GB）
npm start                    # 教材ページから始まる
npm start -- de-morgan       # 教材の ID（または番号）を指定すると、その教材の学習画面から
```

`content/generated/*.proof.json`（Lean のビルドから抽出した証明データ）はリポジトリに入っているので、
教材を読むだけなら Lean のビルドなしでも起動できる。AI が作った Lean の例の検証には Lean のビルドが要る。

### 画面と操作

起動するとまず **教材ページ**（コースごとの教材・進み具合・「次はこれ」）。`Enter` で開くと **学習画面**：
左 2/3 が **ステージ**（紙の証明の数式 → Lean の該当行 → 前後の状態の差分。消えたゴールは赤、出たゴール・増えた仮定は緑）、
右 1/3 に **チューター** が常に出る（会話・確認の質問・入力欄）。幅 100 桁未満では、ステージの下にチューターを出す。
入力欄はいつでも打てる（閲覧モードは無い）。

| 操作 | キー・入力 |
| --- | --- |
| 質問する | 声（`Ctrl+R`）か、打って `Enter`。「次の一手」「一つ戻って」「図を強調して」は操作として、ほかは質問として扱う |
| 話す | `Ctrl+R` を押したまま話して離す（キーリピートが途切れたら離したと見なす）。1 回だけ押すと、黙ると自動で止まる。話している途中の文字が入力欄に流れる。操作はすぐ実行、質問は確かめて `Enter`（外部の AI に送るため） |
| 次 / 前 | 入力欄が空のとき `→` / `←`（解説中は段、ふだんは一手）。`Ctrl+N` / `Ctrl+P` でも一手 |
| Lean の行を選ぶ | 入力欄が空のとき `↑` `↓`（その行の手に移る） |
| この一手を説明して | `Ctrl+E`（ステージで段ごとに説明し、最後に確認の質問） |
| 自分で書く | `Ctrl+W`（ステージが練習の画面になる）。書いたものを見てもらう `Ctrl+T` |
| 確認の質問に答える | 確認の質問が出ている間の次の発言は、その答えとしてチューターが見る（採点はせず、ずれを指摘）。`Esc` でとばす |
| 教材を作る | 「〇〇の教材を作って」と話す・打つ（下の「チャットから教材を作る」） |
| 教材ページ | `Tab`（`↑` `↓` で選び `Enter` で続きから開く） |
| 読み上げ | `Ctrl+O`（ON の間は手を移るたび、解説の段ごと、返答を読む） |
| 閉じる | `Esc`：入力を消す → 解説を閉じる → 確認の質問をとばす → 書くのをやめる |
| その他 | `?`（入力欄が空のとき）操作一覧、`Ctrl+G` 移動の提案に従う、`/tutor claude` `/go 3` `/diagram outside`、`Ctrl+C` 終了 |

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

## Gemini の声で読み上げる

数学アプリ（obsidian の教材の読み上げ）と同じ Gemini TTS（`gemini-3.8-flash-tts`、声 Charon、「落ち着いて、はっきりと」の話し方）で読み上げられる。
`Ctrl+O` で ON にすると、解説の段・チューターの返答を読む。解説では次の段を先に作っておくので、2 段目からの待ちは短い（1 段目は 4 秒ほど）。

```sh
cp .env.example .env.op      # 中身は 1Password の参照（op://…）だけ。.env.op は .gitignore 済み
# .env.op の GEMINI_API_KEY= に、自分の 1Password の項目の参照を書く
npm run start:gemini         # = tsx src/tui/main.tsx --secrets .env.op（起動時に op read で読む）
```

- **鍵は公開リポジトリに入れない**：API キーは起動時に `op read` で 1Password から読み、プロセスのメモリにだけ置く。環境変数には入れない（claude・codex・lake などの子プロセスに渡さない）。ファイル・引数・ログには書かない。
  `op run` で包まないのは、op run が出力をパイプで受けるため TUI から端末が見えなくなり、画面が崩れるから。Gemini にはヘッダー（`x-goog-api-key`）で渡し、URL に載せない。エラーの文に鍵が混じっても伏せて表示する。
- `op://` の参照（Vault・項目の名前）も公開しないため、`.env.op` は手元だけに置く。リポジトリには形だけの `.env.example` を置く。
- **コミット・push の前の検査**：`.githooks/` の pre-commit と pre-push で gitleaks を動かし、秘密が見つかれば止める。`npm install`（prepare）か `git config core.hooksPath .githooks` で有効になる。全体の検査は `npm run secrets:scan`。
- **送るもの**：読み上げる文だけ（Google の Gemini API へ）。画面のチューター欄に送り先を出す。音声は一時ファイルで再生してすぐ消す。
- 鍵が無いとき・`LPL_TTS=say` のときは macOS の say で読む（手元で処理）。声やモデルは `LPL_GEMINI_VOICE`・`LPL_GEMINI_TTS_MODEL`・`LPL_GEMINI_STYLE` で変えられる。

## 声と AI の設定

| 環境変数 | 意味 | 既定 |
| --- | --- | --- |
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
| `LPL_MATH_IMAGES` | `1` で端末の判定を飛ばして数式を画像に、`0` で文字に | 対応する端末なら画像 |
| `LPL_TMATH_BIN` | tmath の場所 | `tmath` |
| `LPL_MATH_FG` | 数式の画像の色（`#rrggbb`） | `#f0b4ff` |

- **外部に送るもの**：claude / codex を選んでいるときだけ、質問・選択中の一手の Lean コードと前後の状態・教材の説明・直前のやり取り 2 件を、それぞれの CLI 経由で Anthropic / OpenAI に送る。画面のチューター欄に送り先を常に出す。固定ヒントは何も送らない。
- **音声**：第一候補は macOS の端末内音声認識（Speech の SpeechAnalyzer）。`native/listen/listen.swift` を初回起動時に `swiftc` でビルドする（`npm run build:native` でも可）。話している途中の文字が 0.1〜0.5 秒で出る。教材の言葉を手がかりとして渡し、認識しやすい誤り（和集号→和集合、補修号→補集合 など）は `src/core/speech.ts` で直す。初回はターミナルにマイクの許可が求められる。
  補助コマンドが無いときは、録音 ffmpeg と手元の whisper（止めてからまとめて文字にする。1 回 7 秒ほど）。どちらも音声は外部に送らず、ファイルにも残さない（whisper のときの一時ファイルはすぐ消す）。
- **保存しない**：会話・音声・AI の Lean の例は保存しない（claude は `--no-session-persistence`、codex は `--ephemeral`）。
- **AI の呼び方**：`claude -p --json-schema … --tools "" --system-prompt …` と `codex exec --sandbox read-only --output-schema …`。どちらも空の一時フォルダで動かし、ツールは使わせない。返答は JSON スキーマで受け、出典の stepId と画面操作の提案を検査してから使う。
- **AI がなくても**：固定ヒント（教材に人が書いたもの。「AI ではない」と表示）と、教材・画面の同期はすべて動く。AI の呼び出しが失敗したら理由を出し、固定ヒントで続ける。
- **AI の Lean の例**：返答に Lean のコードがあれば、危ない命令（`#eval`・`IO`・`set_option`・`sorry`・独自の `axiom`、Mathlib 以外の `import` など）を拒否してから手元の Lean で処理する。受理されれば `o` で一手ずつ開ける。そのときゴールと仮定は Lean の出力で、数式と説明は「AI の説明・未検証」と表示する。AI の返答だけで「証明済み」とは扱わない。

## 実際に実行した検査（2026-12-01）

| コマンド | 結果 |
| --- | --- |
| `npm run lean:check` | `lake build` 成功。4 教材とも再抽出の結果が `content/generated` と完全に一致。sorry・admit・独自 axiom・未完のゴールの陰性対照 4 本を、実際に Lean にかけてすべて弾いた |
| `npm test`（vitest 68 件） | すべて通過。下の受入条件をそれぞれ検査している |
| `npm run typecheck` | エラーなし |
| `npx tsx scripts/ask.ts claude de-morgan dm.unfold "…"` | 約 28 秒で返答。返答の Lean の例（2 つの example）を手元の Lean が受理し、前後のゴールを抽出できた |
| `npx tsx scripts/ask.ts codex intro-inter-subset in.exact "答えは言わずヒントだけ"` | 約 13 秒で、答えを言わずヒントだけの返答 |
| pty 上で `npm start`（fixed） | 起動・閲覧モード・次の一手・終了を確認 |
| pty 上で `npm start`（claude） | 質問 → AI の返答 → AI の Lean の例を Lean が受理、まで確認 |
| ffmpeg の `:default` で 1 秒録音、`say` で作った音声を whisper small で文字起こし | 「次の一手。」と認識（手がかりの文を渡さないと「次の言って」になったので、手がかりの文と言い換えを入れた） |

受入条件とテストの対応：

- 同じ教材が固定した Lean / Mathlib でビルドでき、sorry / admit / 独自 axiom がなく、未完のゴールを検証済み扱いしない → `lean:check`、`test/proofData.test.ts`
- 数式 → Lean の範囲、Lean の行 → 数式と図、前へ／次へ → 前後の状態が一致し、表示している状態がビルドから作ったデータと一致する → `test/lesson.test.ts`、`test/proofData.test.ts`（ソースのハッシュ一致）、`test/app.test.tsx`
- 「この一手を説明して」が現在の stepId を使い、古い返答で画面が動かない。「一つ戻って」で三つの表示がそろって戻る → `test/state.test.ts`、`test/app.test.tsx`
- 音声認識の失敗・許可拒否、モデルの障害でも手入力と固定教材で続けられ、未設定の機能を動くように見せない → `test/app.test.tsx`
- 音声・テキストの操作は allowlist に限り、存在しない stepId は拒否、曖昧なら聞き返す → `test/commands.test.ts`

マイクの許可を実際に拒否した状態での確認と、ネットワークを切った状態での実機確認はしていない（どちらもテストの模擬で確認）。

## 教材

| コース | ID | 内容 | Lean |
| --- | --- | --- | --- |
| 1. 論理と集合 | `logic-imp` | 命題と証明：→ と intro・exact、三段論法 | `Imp.lean` |
| | `logic-and-or` | かつ・または：obtain・constructor・rcases・left/right | `AndOr.lean` |
| | `intro-inter-subset` | 入口：A ∩ B ⊆ A（intro・exact・`.1`・example） | `Intro.lean` |
| | `de-morgan` | (A ∪ B)ᶜ = Aᶜ ∩ Bᶜ を ext・所属の言い換え・両方向で。対の法則で排中律の使いどころ | `DeMorgan.lean` |
| | `quantifiers` | ∀ と ∃：intro・h x・use・obtain | `Quant.lean` |
| 2. 等式・数・帰納法 | `rewrite-calc` | rw・calc・ring | `Rewrite.lean` |
| | `even-add` | 偶数＋偶数は偶数（Even を ∃ として読む） | `EvenAdd.lean` |
| | `induction-sum` | 2·(0+1+…+n) = n(n+1) を帰納法で | `InductionSum.lean` |
| 3. 関数・位相・統計 | `injective-comp` | 単射の合成は単射（apply で後ろ向きに） | `InjComp.lean` |
| | `open-inter` | 開集合 2 つの共通部分。`hs.inter ht` と公理 `isOpen_inter`、3 つなら 2 回 | `Topology.lean` |
| | `speed-zones` | 人工データの速度を半開区間のゾーンに分けた棒グラフ。境界値と、隣のゾーンが交わらないこと | `SpeedZones.lean` |


公理の検査の結果、`compl_union_eq` は `propext, Quot.sound` だけで `Classical.choice` を使わず、`compl_inter_eq` は `by_cases` のため `Classical.choice` を使う。画面の Lean 欄の下に、定理ごとの公理を出している。

### git に入れない教材（content/private）

著作権に配慮が要る教材（市販の本の章立てに沿ったカリキュラムなど）や個人の教材は、`.gitignore` 済みの場所に置く。
アプリと抽出スクリプトは、公開の教材と同じ形で読み込む。リポジトリにコミットするのは枠組み（コード）だけ。

| 置き場所 | 中身 |
| --- | --- |
| `content/private/courses/*.json` | カリキュラム（章・節と、作成済み／予定の教材。`src/core/curriculum.ts` の形） |
| `content/private/lessons/<id>/lesson.json` | 教材の説明 |
| `content/private/generated/<id>.proof.json` | Lean から抽出した証明データ（`npm run lean:extract -- --server <id>` で作る） |
| `lean/LeanProofLens/Private/*.lean` | 教材の Lean（`leanFile` は `LeanProofLens/Private/…`） |

カリキュラムの予定の節は、教材ページで選んで `Enter`、またはまとめて `npx tsx scripts/make-curriculum.ts` で教材にできる（保存先は手元の `~/.local/share/lean-proof-lens/generated`）。

### 教材の追加方法

1. `lean/LeanProofLens/Lessons/<名前>.lean` に定理を書き、各手の前の行に `-- @step <stepId>` を付ける。印から次の印まで（または宣言の終わりまで）が一手。一手が複数行・複数タクティクでもよい。`· -- @step …` のように箇条の印と同じ行にも書ける。すべてのタクティクがどれかの印に入っている必要がある。
2. `lean/LeanProofLens.lean` に import を足し、`npm run lean:build`。
3. `content/lessons/<教材 ID>/lesson.json` を書く（`course`・`learn`・`prerequisites`・`minutes` は教材ページに出る）（`src/core/types.ts` の `LessonContent`）。`parts[].decl` は定理の完全名（example なら `example@<行>`）。各 `steps[]` に stepId・TeX 断片 ID・図の領域 ID・何が変わったか／なぜ正当か／文法・固定ヒントを書く。図は `venn`（領域 `outside` `a` `b` `ab`）か `bars`（領域 `zone<i>` と `edge:<値>`）か `none`。
4. `npm run lean:extract -- --server <教材 ID>…`（常駐の Lean でまとめて。Mathlib の読み込みは 1 回）か `npm run lean:extract -- <教材 ID>` で `content/generated/<教材 ID>.proof.json` を作る。検証に失敗すると終了コード 1。
5. `npm test`。教材と Lean の stepId の過不足、存在しない TeX 断片・図の領域があれば読み込みで止まる。

TeX と図と日本語は人が書いたもので、形式検証はされていない。画面でも「Lean の出力」は前後の状態だけと区別している。

## 構成（Web 版を前提にした層）

```
lean/                 Lean 4.30.0 + Mathlib v4.30.0（lake-manifest で commit まで固定）
  Extract.lean        InfoTree を走査し、タクティクの範囲・前後のゴール・メッセージ・公理を raw JSON に出す
src/core/             表示にも実行環境にも依存しない（Node の API・ink・react を import しない。テストで検査）
  types.ts            教材・証明データの型
  proofData.ts        raw → ProofData の変換と検証。Lean 側との境界（抽出方式や版を替えるときはここだけ）
  lesson.ts           教材と証明データを stepId で結合・検査、行 ↔ 手の対応
  state.ts            画面全体で共有する選択状態と会話（純粋な reducer）
  commands.ts         音声・テキスト → allowlist のコマンド／質問／聞き返し
  tutor.ts            チューターへの依頼の組み立て、返答の検査、固定ヒント
  generated.ts        AI の Lean の例の事前検査と、教材への変換
  tex.ts diagram.ts   端末向けの TeX→Unicode、図のモデル（Web では KaTeX と SVG に置き換える）
src/node/             Node 専用：lake の実行、教材の読み込み、claude/codex の CLI、録音と文字起こし
src/tui/              ink（React）の TUI
src/server/           Web 用 API（127.0.0.1 のみ。画面はまだ無い）
```

Web 版にするときの方針：

- ブラウザは `src/core` と `GET /api/lessons/:id` の教材データだけで、画面の同期・コマンド解釈・固定ヒントまで動かせる（Lean も AI も要らない）。
- `POST /api/tutor` は教材 ID・stepId・質問だけを受け、依頼はサーバーが検証済みデータから組み立てる（ブラウザが送るゴールは信用しない）。API キーや CLI はサーバー側だけ。
- AI の Lean の例の検証（`/api/verify`）は既定で無効。公開するなら、ネットワークを持たないコンテナなどの別サービスに分ける。いまの事前検査は禁止語の一覧で、サンドボックスの代わりにはならない。
- 音声はブラウザの録音と、サーバー側の文字起こしに置き換える（`src/node/voice.ts` の役割）。

## 参考にした OSS と採否

| 対象 | 扱い |
| --- | --- |
| SubVerso（第一候補） | 未採用・未評価。まず Lean の `InfoTree` を直接読む自前の抽出器（`lean/Extract.lean`、約 110 行）で、範囲・前後の状態・公理が過不足なく取れたため。SubVerso に替える場合は `src/core/proofData.ts` の変換器を書き足し、UI は `ProofData` のまま |
| Verso Blueprint | 「数式と Lean の対応を ID で結ぶ」考え方だけ参考。コードは使っていない |
| ProofWidgets / lean4web | 使っていない（将来、図のウィジェットとライブエディタの候補） |
| LeanTutor（論文）・Hydor | 「答えを言わずにヒント」「押して話す・文字起こしの確認」の考え方だけ参考 |
| 使っている依存 | Mathlib（Apache-2.0）、ink・react・string-width（MIT） |

## 未実装の範囲

- 練習の画面は 1 つの定理の証明の中身だけを書く（定理の主張や補題を自分で書くことはできない）。マウス・範囲選択・元に戻す（undo）は無い
- 練習の検査はタクティクの範囲と状態だけで、教材のような TeX・図との対応は付かない
- 任意の Lean コードをサーバーで実行する Web 版、ライブエディタ（lean4web など）
- Web の画面（KaTeX・SVG のベン図と棒グラフ）。API と core だけがある
- マウスでの選択（TUI はキーボードのみ）
- 常時録音・話し終わりの自動検出（意図的に作っていない。Ctrl+R で始めて止める）。音声入力は macOS のみ
- 統計の題材の平均・検定（データ構造は `bars` の図と同じ形で足せる）。度数の集計は TypeScript で、Lean では検証していない
- 位相の題材の図はベン図の流用（円は直観の例で、証明ではないと表示）

<div align="center">

# Lean Proof Lens

**Lean 4 の証明を一手ずつ、紙の証明と並べて読む。**

数学と Lean をいっしょに学ぶ、話しかけられるチューター付きのターミナルアプリ。

[すぐ始める](#すぐ始める) · [ガイド](docs/guide.ja.md) · [教材](docs/guide.ja.md#教材) · [English](README.md)

<img src="docs/assets/read-a-proof.gif" alt="ド・モルガンの法則を読む：Lean の一手を開くと、紙の証明のその一文と並んで出る" width="880">

</div>

## なぜ

Mathlib の証明は簡潔で、紙の証明は行間を飛ばす。Lean Proof Lens は二つを並べ、Lean の一手ずつが紙の上で何をしているのかを、自分の言葉で言えるようにする。AI に証明を書かせるための道具ではない。

## できること

- **証明のレンズ**：Lean の一手の隣に、紙の証明のその一文。手・補題・定義・仮定を、その場で好きなだけ深く開ける。
- **式のページ**：意味を理解したい式（統計・線形代数・微積・最適化）は、導出を一段ずつ追う。「なぜ」の問いがあり、段ごとに確かさの印（Lean で証明・数値で確認・説明のみ）が付く。
- **端末の中で綺麗な数式**：[terminal-math](https://github.com/sodeyama/terminal-math) があれば、数式は TeX から組版し、グラフや図は画像として、端末の中にくっきり描く（Ghostty・kitty）。対応していない端末では Unicode の文字で出す。
- **正しさは Lean が決める**：ゴールと仮定は Lean 4 と Mathlib の出力。AI の言葉ではない。
- **声のチューター**：Gemini Live とリアルタイムに話す。答える前に画面を読み、教材を検索する。話しかければ止まる。
- **自分で書く**：練習の画面を、常駐の Lean がその場で検査する。
- **チャットから教材を作る**：頼めば AI が案を作り、Lean が受理したものだけを教材にする。
- **キーボードで**：vim のキー（`hjkl`・`gg`・`G`）と `Ctrl` の操作。マウスも使える。

<div align="center">
<img src="docs/assets/follow-a-derivation.gif" alt="式のページ：x² の導関数を差分商から導く。割線のグラフ・数表・接線" width="880">
</div>

## すぐ始める

```sh
git clone https://github.com/sodeyama/lean-proof-lens && cd lean-proof-lens
npm install && npm link       # plens コマンドを入れる
plens                         # 教材ページから
plens de-morgan               # 教材を指定して開く
```

ほかはどれも無くても動く。無いときは、その機能だけが使えなくなる（くわしくは[ガイド](docs/guide.ja.md#セットアップ)）：

| あれば使うもの | 足される機能 | 無いとき |
| --- | --- | --- |
| Lean 4 + Mathlib（`npm run lean:build`） | 自分で書いた証明の検査、AI の例の検証 | 教材は全部読める（手と状態は取り出し済み） |
| [terminal-math](https://github.com/sodeyama/terminal-math) | 数式を TeX から組版、グラフを画像で（Ghostty・kitty） | 数式と図は Unicode の文字で出す |
| `claude` か `codex`（PATH に） | AI のチューター、チャットから教材を作る | 教材に書いた固定ヒント。どこにも送らない |
| Gemini の API キー（`plens --gemini`） | 声のチューター（Gemini Live）と Gemini の読み上げ | `Ctrl+R` は手元の音声認識で押して話す。読み上げは macOS の `say` |

## 操作

| キー | すること |
| --- | --- |
| `j` `k` / `↑` `↓` | 行を選ぶ |
| `l` `Enter` / `→` | 開く（開いていれば閉じる） |
| `h` `Esc` / `←` | 内側から閉じる |
| `gg` `G` | 最初・最後の行 |
| `Tab` | 教材ページ ⇄ 学習画面 |
| `i` | 質問を打つ（`/` はコマンド） |
| `Ctrl+R` | 声のチューターと話す |
| `?` | 全部の操作 |

## 教材

公開の教材は 27 本で、どれも日本語と英語がある。分野は、論理と集合、位相、数と式・帰納法、統計、線形代数、微積、最適化。定理は Lean の証明として読み、ウィシャート分布の密度や MH 法の受理確率のような式は、導出として読む。[教材の一覧](docs/guide.ja.md#教材)と[教材の足し方](docs/guide.ja.md#教材の追加方法)も見てほしい。

## プライバシー

- API キーは 1Password に置き、起動時にメモリへ読む。リポジトリ・ファイル・ログ・子プロセスには渡さない。
- 質問は自分で選んだチューター（Anthropic・OpenAI・Google）へ送る。送り先はいつもチューター欄に出る。会話は手元にだけ保存し、音声は保存しない。

くわしくは[声のチューター](docs/guide.ja.md#声のチューターgemini-live)と[声と AI の設定](docs/guide.ja.md#声と-ai-の設定)。

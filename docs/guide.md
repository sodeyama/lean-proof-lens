# Lean Proof Lens — Guide

English | [日本語](guide.ja.md) · [← README](../README.md)

A learning tool for reading Lean 4 proofs one tactic at a time, side by side with the paper proof (formulas, diagrams, and prose).
The goal is not to have an AI write proofs for you. It is for you to be able to explain, in your own words, what each Lean step does in the paper proof.

The main program is a **terminal UI (TUI)**, started with the `plens` command. A web version is planned. The code is split into layers that share `src/core`, and only the API server (`npm run serve`) exists so far.

The basic loop:

1. Ask a question by voice or chat.
2. The tutor explains it in the lens on the left (the whole proof first, then the step you open: formulas, Lean, and how the proof state changes).
3. A check question asks you to put it in your own words.

> **Language.** Every public lesson comes in Japanese (`lesson.json`) and English (`lesson.en.json`). Start with `plens --lang en` to read the English lessons; the tutor then answers in the language you use. With `--lang en` the on-screen interface (menus, key hints, notices) is in English too.

```
De Morgan's law  Verified by Lean  Theorem 1/2  ●●●●●●●●●●●  Step 5/11   Theorem: (A ∪ B)ᶜ = Aᶜ ∩ Bᶜ
 Theorem 1/2  (A ∪ B)ᶜ = Aᶜ ∩ Bᶜ                                      │ Tutor  AI (claude)
     LEAN                        │ Paper proof (nothing skipped)       │ You  Why are there two goals now?
  4    · intro h                 │ (→) Assume x ∈ (A ∪ B)ᶜ             │ AI  Proving "and" means proving both…
› 5 ▾    constructor             │ Split "and" into two goals          │ ┌ Check question
  ▎ LEAN state                 ⇄ What changed                          │ │ Which part of h proves the first goal?
  ▎ before ⊢ ¬x ∈ A ∧ ¬x ∈ B     One goal became two: x ∉ A and x ∉ B  │ └ Answer by voice or text
  ▎ after  ⊢ ¬x ∈ A  ⊢ ¬x ∈ B
  ▎ This step uses             ⇄ On paper
  ▎  tactic  constructor       ⇄ split a goal into its parts
  6      · intro hA              │ x ∉ A: if x ∈ A, h is violated
── Step 5 ───────────────────────────────────────────────────────────
```

## Setup

The tool is tested on macOS (Apple Silicon). Voice input works only on macOS. The other features should also work on Linux, but this has not been tested.

| You need | For | How to install |
| --- | --- | --- |
| Node.js 20 or later | the app | <https://nodejs.org/> or `brew install node` |
| git | getting the code | `xcode-select --install` (macOS) |
| [elan](https://github.com/leanprover/elan) (Lean toolchain manager) | practice checks, lesson verification, verifying the AI's examples | `curl https://raw.githubusercontent.com/leanprover/elan/master/elan-init.sh -sSf \| sh` |
| [terminal-math](https://github.com/sodeyama/terminal-math) (`tmath`), optional | typesetting formulas as images | see "Install terminal-math" below |
| `claude` (Claude Code) or `codex` (Codex CLI), optional | the AI tutor and lesson generation | install each with its vendor's instructions and sign in yourself (see "The AI tutor and the vendors' terms") |
| Xcode command line tools (`swiftc`), optional | on-device speech recognition (macOS) | `xcode-select --install` |

### 1. Install the app

```sh
git clone https://github.com/sodeyama/lean-proof-lens.git
cd lean-proof-lens
npm install
npm link                     # installs the plens command into npm's global bin (on your PATH)
plens --help
```

If you do not want to use `npm link`, run `npm start` inside the repository. To open a specific lesson, use `npm start -- de-morgan`.

The repository includes `content/generated/*.proof.json`, the proof data extracted from the Lean build. You can therefore start the app and read lessons without setting up Lean (step 2).

### 2. Set up Lean and Mathlib (for practice and verification)

```sh
cd lean
lake exe cache get           # download prebuilt Mathlib files (several GB, first time only)
lake build                   # build the lessons' Lean files
cd ..
```

The Lean version is pinned in `lean/lean-toolchain` (Lean 4.30.0), and the Mathlib version in `lean/lake-manifest.json` (Mathlib v4.30.0). elan installs the matching Lean version automatically.

### 3. Install terminal-math (optional, for typeset formulas)

`tmath` is a CLI by the same author that typesets Markdown and LaTeX as images. It is written in Rust and uses no TeX, no browser, and no network.

With it installed, `plens` shows typeset images for these formulas:

- the theorems
- the paper proofs
- the tutor's replies

Without it, formulas are shown as Unicode text.

1. Install a Rust toolchain from <https://rustup.rs>. The installer builds `tmath` from source.
2. Install `tmath`. The binary goes under `~/.local/share/tmath`, and a launcher script goes into `~/.local/bin`. The installer does not edit your shell rc files or `PATH`.

   ```sh
   curl -fsSL https://raw.githubusercontent.com/sodeyama/terminal-math/main/scripts/install.sh | bash
   # to read the script before running it:
   #   git clone https://github.com/sodeyama/terminal-math.git && bash terminal-math/scripts/install.sh
   ```

3. Check the install. If `~/.local/bin` is not on your `PATH`, add it with the command the installer prints.

   ```sh
   tmath --version              # 0.4.0 or later (plens uses tmath mod-render)
   tmath diagnose               # checks the terminal, the launcher, and the tmux graphics path
   ```

4. Use a terminal that can draw Kitty graphics Unicode placeholders: Ghostty, kitty, WezTerm, or herdr. It has been tested on Ghostty and herdr.
   Inside tmux, run `tmux set-option -g allow-passthrough on`, and put the same setting in `~/.tmux.conf`.
5. To update, run the same install command again. If `tmath` is installed somewhere else, point `LPL_TMATH_BIN` at it.

When it works, the tutor panel says at startup that formulas are typeset images by tmath. If images look wrong, `LPL_MATH_IMAGES=0` switches back to text.

### 4. Start

```sh
plens                        # start at the lesson library
plens de-morgan              # open a lesson by ID (or number) directly
plens --lang en              # English lessons
plens --gemini               # use Gemini: the voice tutor (Ctrl+R) and reading aloud (see "Voice tutor (Gemini Live)")
```

Press `?` for the list of keys. Quit with `Ctrl+C`.

### The AI tutor and the vendors' terms

The AI tutor runs your own copy of `claude` (Anthropic's Claude Code) or `codex` (OpenAI's Codex CLI) as a child process. You install it on your own machine and sign in to it yourself.

- **How it calls them.** The app uses `claude -p` and `codex exec`. Both are non-interactive modes that each vendor documents.
- **Your credentials.** The app does not show any vendor's sign-in screen. It never reads, stores, or relays your tokens or API keys.
- **The CLIs themselves.** The app does not modify the CLIs and does not bundle them.
- **Billing.** Usage counts against your own plan: your subscription's usage limits, or your API billing.
- **Without AI.** The app also works with fixed hints only (`LPL_TUTOR=fixed`).

What we checked in each vendor's terms (as of 2026-12-01). Terms change, so check each vendor's current documents before you rely on this.

**Anthropic (Claude Code)**

- An end user signing in to the unmodified Claude Code binary with their own subscription is not restricted. [Legal and compliance](https://code.claude.com/docs/en/legal-and-compliance) says: "Nor does it prevent an end user from signing in to the unmodified Claude Code binary with their own Claude subscription".
- `claude -p` is documented as a CLI for scripts ([Run Claude Code programmatically](https://code.claude.com/docs/en/headless)).
- Third-party developers may not offer Claude.ai login in their own products. They also may not route requests through subscription credentials on behalf of their users. Developers building products are asked to use API keys (same page).
- The usage limits of the Pro, Max, and Ultra plans assume "ordinary, individual usage" (same page).
- This app stays on the permitted side: it provides no login and relays no credentials, and it only runs your own CLI on your own machine.
- If you plan a use where the subscription question is unclear, such as letting other people use it or running it heavily all the time, run `claude` with `ANTHROPIC_API_KEY` (an API key from the Claude Console).

**OpenAI (Codex CLI)**

- `codex exec` reuses the CLI's saved sign-in.
- For automation, API keys are the recommended default ([Non-interactive mode](https://learn.chatgpt.com/docs/non-interactive-mode): "API keys are the right default for automation").
- [Sign in with ChatGPT](https://developers.openai.com/cookbook/articles/sign-in-with-chatgpt) says: "ChatGPT plan usage is available to open-source projects, personal projects that run locally, and selected private apps."
- Paid apps and remotely hosted apps need to apply first (same page).
- The Codex CLI itself is licensed under Apache-2.0.

**For everyone**

- Do not share accounts.
- What the app sends to the tutor is processed under each vendor's terms and usage policy. This is the question, the selected step's Lean code and proof states, the lesson text, and the last two exchanges.
- This is an unofficial tool and is not affiliated with Anthropic or OpenAI. "Claude Code" and "Codex" are those companies' product names, and the tool's name does not use them.
- If a future web version let other people use the AI (a hosted service), the conditions would change. Anthropic would require an API key, and OpenAI would require an application.

## Screens and keys

The app starts at the **lesson library**, which shows the courses, your progress, and a "next up" suggestion. `Enter` opens a lesson in the **learning screen**:

- **Lens** (left two thirds): the whole proof first, then the parts you open, in place.
- **Tutor** (right third): always visible, with the conversation, check questions, and the input box.

The lens starts with the **whole picture**: the theorem statement, then the full proof as a side-by-side table, Lean on the left and the paper proof on the right.

Opening a row expands it in place. The rows below stay where they are and move down. Lean and paper always open together, as aligned pairs, inside a card: Lean on a bluish background, paper on a cream one.

1. Open a **step**. Left: the Lean state before and after, and the Lean words used. Right: what changed and why it is valid. Below that are the lemmas, definitions, hypotheses, and tactics the step uses, each with its Lean name on the left and its paper meaning on the right.
2. Open a **lemma or definition** inside it. Left: its statement or definition from the resident Lean (`#check`, `#print`). Right: the paper definition, a plain explanation, examples and non-examples.
3. Keep opening the names those mention, as deep as you like. Each level has its own rail color (yellow, green, pink, cyan). A hypothesis made by an earlier step takes you to that step.

Only one step is open at a time; opening another closes the previous one. The rule line at the bottom shows the open path, such as "手 2 › Iio_union_right › Set.Iio". The last line is only a helper: the Lean goal before and after the current step.

One page shows one theorem. When a lesson has several theorems, the top bar shows which one you are on ("定理 2/3") and counts steps within that theorem.

Below 100 columns, the tutor moves under the stage. Keys follow vim. With the input box empty, letters are commands; Japanese (IME) text goes straight into the input box.

| Action | Keys / input |
| --- | --- |
| Key basics | vim style. With the input box empty, letters are commands: `h` `j` `k` `l` move, `gg` goes to the first row and `G` to the last. Arrow keys and the `Ctrl` keys still work. To type letters, press `i` (or `a`); to type a command, press `/`. `Esc` goes back to command keys. Japanese (IME) input can be typed directly |
| Ask | Voice (`Ctrl+R`) or type and press `Enter`. "Next step", "go back one", and "highlight the diagram" are treated as commands; anything else is a question |
| Talk with the voice tutor | With a Gemini key (`plens --gemini`): `Ctrl+R` starts a real-time conversation with the voice tutor (Gemini Live), and pressing it again ends it. Speaking over the tutor stops its voice, and so does `Esc`. Questions typed during the conversation are answered by voice too. See "Voice tutor (Gemini Live)" |
| Talk (without a key) | Hold `Ctrl+R` while you speak and release it. A gap in key repeat counts as release. A single press stops automatically after silence. The words appear in the input box as you speak. Commands run at once; questions wait for you to press `Enter`, because they are sent to an external AI |
| Open / close | With the input box empty: `j` `k` (`↑` `↓`) choose a row (including rows inside what is open), `l` or `Enter` (`→`) opens it (or closes it if open), `h` (`←`) or `Esc` closes the innermost level, `gg` / `G` go to the first / last row, `Backspace` closes everything. During an explanation, `l` / `h` move between explanation stages |
| Next / previous step | `Ctrl+N` / `Ctrl+P`, or say "次の一手" / "一つ戻って". If a step was open, the new step opens instead |
| Next / previous theorem | `Ctrl+F` / `Ctrl+B` on the learning screen. `/go 3` means step 3 of the current theorem |
| Explain this step | `Ctrl+E`. The stage explains in stages and ends with a check question |
| Write it yourself | `Ctrl+W` turns the stage into a practice editor. `Ctrl+T` asks the tutor to review what you wrote |
| Answer a check question | While a check question is shown, your next message counts as the answer. The tutor does not grade it; it points out gaps. `Esc` skips the question |
| Make a lesson | Say or type "make a lesson on …" (see "Making lessons from chat") |
| Lesson library | `Tab`. Choose with `j` `k` (`↑` `↓`), and press `l` or `Enter` to continue where you left off. `gg` / `G` jump to the first / last item. `Ctrl+F` / `Ctrl+B` page forward and back |
| Read aloud | `Ctrl+O` turns reading on or off. Turning it off also stops speech in progress. You can also say or type "読み上げを止めて" / "読み上げオン", or `/speak on` / `/speak off`. While it is on, the app reads each step as you move, each explanation stage, and each reply |
| Mouse | Click a row in the lens to choose it, and click again to open or close it. The wheel moves the choice; in the library it scrolls three rows at a time. While the mouse is on, hold Option (Shift in some terminals) and drag to select text. `LPL_MOUSE=0` turns the mouse off |
| Stop | `Esc` stops the voice tutor's answer, or cancels a question still waiting for claude or codex |
| Close | `Esc` works in this order: clear input, close the explanation, close the innermost open level, skip the check question, stop writing |
| Other | `?` (with an empty input box) shows the key list. `Ctrl+G` follows a suggested move. `/tutor claude`, `/go 3`, `/diagram outside`. `Ctrl+C` quits |

### Definitions

In the library, each lesson is followed by 📖 rows for the definitions it uses. For example, "Intersection of two open sets" is followed by topological space and open set.

- Selecting a 📖 row shows the paper definition on the right.
- `Enter`, or a second click, opens the lesson with the first step that uses the definition open, and the definition open inside it. You see the paper definition, a plain explanation, examples and non-examples, the Lean definition, and the lessons that use it. `Esc` closes it.
- In the lens, every open step lists the definitions it uses, so you can open them from there too.

The definitions in `src/core/definitions.ts` are standard mathematics, written from scratch.

### Making lessons from chat

Ask for a lesson, for example "make a lesson on: the sum of two even numbers is even".

1. The tutor (claude or codex) drafts a lesson: the theorem, the Lean proof, an explanation of each step, and check questions.
2. The resident Lean checks the draft.
3. If Lean rejects it, the Lean errors go back to the tutor for a new draft, up to 3 times.

Only drafts that Lean accepts are added to the library under "lessons made from chat". They are saved locally in `~/.local/share/lean-proof-lens/generated/` (`LPL_DATA_DIR` changes the location) and loaded again next time. They never go into the public repository.

Goals and hypotheses come from Lean's output. Explanations and formulas are labelled "AI explanation, unverified".

### Learning record

Only three things are saved, in `~/.local/share/lean-proof-lens/progress.json`:

- the steps you have read
- how many check questions you answered
- the last step you opened

They are used for the progress bars and for "continue where you left off".

### Guided explanations on the stage

The tutor does not put long explanations in the right column. It splits them into a 2–6 stage "guided explanation" shown on the stage:

- Each stage highlights the Lean lines to look at, sometimes only part of a line, and shows the explanation and typeset formulas right below them.
- Some stages show the before/after proof state, which is Lean's output.
- The right column shows only a summary and the list of stages.

Keys and behavior:

- `→` / `Enter` moves to the next stage, `←` to the previous one, and `Esc` closes the explanation.
- With read-aloud on, each stage is read, and the app moves on when the reading ends.
- Fixed hints (not AI) work too. `Ctrl+E` turns a lesson's own explanation into stages: the paper proof → the state before → how Lean writes it → what changed → why it is valid.
- Line numbers and text that the AI points at are checked against the real code before they are used. If they do not exist, that stage points at no line.

### Writing it yourself (practice)

`Ctrl+W`, or typing "自分で書く", turns the stage into a practice editor. You write your own proof under the statement of the current theorem, renamed to `example`.

- When you stop typing for 0.6 seconds, the resident Lean checks your proof. `Ctrl+S` checks at once. Error lines get ✗, and you see a verdict: ✓ accepted / △ goals remain / ✗ error.
- The proof state at the cursor line (hypotheses and the ⊢ goal, from Lean) is shown below. A fixed comparison tells you which lesson step has the same state.
- Common errors get a fixed explanation (not AI), shown next to Lean's original message.
- `Ctrl+T` sends your code, Lean's verdict and messages, and the state at the cursor to the tutor for review (mode: review).
  - The AI explains what your code does, points out mistakes based on Lean's messages, and gives one hint about the direction of a fix. It never gives finished code.
  - The fixed-hint tutor builds its review from Lean's verdict and the lesson comparison only.
- Symbols work as in VS Code's Lean mode: `\in`→∈, `\and`→∧, `\or`→∨, `\not`→¬, `\to`→→, `\iff`→↔, `\sub`→⊆, `\cup`→∪, `\cap`→∩, `\^c`→ᶜ, `\<` `\>`→⟨ ⟩, `\.`→·, `\R`→ℝ.
- `Esc` returns to the question box and keeps your text; `Ctrl+W` goes back to it. `Esc` with an empty input box stops writing.
- Drafts are kept per lesson until you quit. They are not saved to disk.

**Resident Lean.** At startup, `lean/Extract.lean --server` starts in the background and loads Mathlib once.

- After that, each check takes 0.01–2.5 seconds.
- Loading takes tens of seconds with enough free memory, and several minutes when memory is tight and swapping.
- You can start writing while it loads; checking starts as soon as Lean is ready. `Ctrl+L` restarts it.
- Your code is passed to Lean on standard input and never written to a file. Only `import Mathlib` is accepted.

### Typeset formulas (terminal-math)

This needs `tmath` and a terminal that draws Kitty graphics Unicode placeholders (Ghostty, kitty, herdr, WezTerm). With both, `tmath mod-render` typesets these formulas as images:

- the theorems
- the TeX fragments
- `$…$` in explanations
- the tutor's replies

At startup, all lesson formulas are typeset in one batch and sent to the terminal as virtual placements. The screen itself only contains placeholder characters, so ink's redraws and line wrapping keep working. Inside tmux the images are wrapped for passthrough, which needs `allow-passthrough on`.

When an image cannot be made, the formula is shown as Unicode text. This happens when `tmath` is missing, the terminal is unknown, typesetting fails, or the image does not fit. `t` switches to raw TeX.

### Figures

On the same terminals, the lens adds small figures on the paper side. They are intuition, not proof, and each says so.

- An open step shows the lesson's Venn diagram or bar chart, with the regions that step is about highlighted.
- An open definition shows its picture: inclusion, complement, image and preimage, injective and surjective maps, a Hasse diagram, open and closed sets, balls, the triangle inequality, continuity, Hausdorff, connectedness.
- An open name shows a number line for intervals and upper bounds.
- Every public lesson has figures under its theorems, and some on key steps.

Figures are built as SVG, turned into PNG with `@resvg/resvg-js`, and sent through the same Kitty path as formulas. Without image support, steps fall back to the text diagrams.

#### Writing figures for a lesson

A lesson lists its figures in `figures` in `lesson.json`, and refers to them with `figureIds` on a part (shown under the theorem in the overview) or on a step (shown when the step is opened). Text inside a figure uses only symbols and Latin letters, so the Japanese and English lessons share the same figure and only `caption` is translated.

Most figures are written as a kind plus numbers; `src/core/figureGallery.ts` has one example of each:

| Kind | Draws |
| --- | --- |
| `venn`, `venn3` | Venn diagrams of two or three sets, with chosen regions shaded |
| `numberline` | intervals with open or closed ends, and points |
| `map` | a map between two sets as arrows |
| `hasse` | a Hasse diagram of a partial order |
| `balls` | balls and neighbourhoods in the plane, with points and segments |
| `graph` | states and arrows (for example a Markov chain) |
| `function` | graphs of `y = f(x)` from expressions such as `x^2` or `sin(2*x)`, with a shaded area, points, and vertical lines |
| `sequence` | a sequence converging to a limit, with an ε band |
| `density` | normal, uniform, exponential, chi-squared, and gamma densities, with a shaded probability |
| `simulation` | a seeded random experiment: draw a sample, compute a statistic (sum, mean, sum of squares, max, min, variance) many times, and overlay the theoretical density |
| `mcmc` | a seeded Metropolis chain: the histogram of visited points over the target density (written as a formula, need not be normalised) |
| `values` | a table of values: substitute values for a variable and compute the formulas (e.g. a difference quotient approaching 2); numbers are never typed by hand |
| `linmap` | a 2×2 linear map: the grid before and after, and the parallelogram of two vectors |
| `bartlett` | a check of the Bartlett decomposition: QR of seeded standard normal matrices, with the histogram of r_jj² over the chi-squared density |
| `jacobian` | the Jacobian of R → RᵀR by numerical differentiation, in a table next to the formula 2^p ∏ r_jj^(p+1−j) |
| `histogram` | a histogram from counts or samples |
| `scatter` | a scatter plot with group means, a line, a direction arrow, or covariance ellipses |
| `boxplot` | box plots of several groups |
| `svg` | anything else: an SVG body with named colours such as `{blue}`; no scripts or external references |

Expressions are evaluated by a small parser (`src/core/expr.ts`), never by `eval`; a lesson with an expression it cannot read fails to load. The public lessons' figures are generated by `scripts/gen_figures.py`.

## Voice tutor (Gemini Live)

The app talks with you in real time through Gemini Live (`gemini-3.8-live`, voice Charon), the same as the math notes app.

### Setup

You need macOS, a Gemini API key stored in 1Password, the 1Password CLI (`op`), and the Xcode Command Line Tools (`swiftc`).

1. Write the key's reference, never the key itself. `.env.op` is git-ignored.

   ```sh
   cp .env.example .env.op
   # set GEMINI_API_KEY= in .env.op to your 1Password item's reference (op://<Vault>/<item>/credential)
   ```

2. Unlock 1Password, then start the app. The key is read with `op read` at startup and kept only in memory.

   ```sh
   plens --gemini               # = --secrets <repo>/.env.op; npm run start:gemini does the same
   ```

3. The audio helper (`native/bin/lpl-duplex`) is built automatically on first start (tens of seconds). To build it by hand, run `npm run build:native`.
4. Press `Ctrl+R`. The first time, macOS asks whether your terminal app (Terminal, iTerm, Ghostty, …) may use the microphone; allow it. To change it later, go to System Settings › Privacy & Security › Microphone.
5. To check that it works:
   - At startup the tutor panel says "声の会話: Gemini Live。Ctrl+R で始めて終える。" If it does not, either the key could not be read (1Password locked, or a wrong reference in `.env.op`) or the helper could not be built; the reason appears in the same panel.
   - After `Ctrl+R`, "● 会話中 聞いています" appears under the tutor panel, and the bar next to it moves when you speak.
   - Ask "この手は何をしているの？"; the answer starts within 1–2 seconds.

If something is off: without a key, or with `LPL_LIVE=0`, `Ctrl+R` stays push-to-talk input. If the connection drops (a long conversation or a network cut), press `Ctrl+R` again to reconnect.

### Use

`Ctrl+R` starts the conversation and pressing it again ends it.

- **Tempo.** Answers stream while they are spoken; speech starts about 1–2 seconds after a question. Speaking over the tutor stops its voice at once (barge-in). `Esc` also stops it, and the rest of the stopped answer is not played.
- **It reads what it needs.** Gemini has tools and reads before it answers:
  - `read_current`: the current screen (lesson, theorem or formula, the step's Lean code, goals before and after, the paper proof, formula parts and route)
  - `search_lessons` and `read_lesson`: search all lessons and the definitions, and read a lesson or a step in detail
  - `read_definition`: the definitions, and Lean or Mathlib names (asking the resident Lean for `#check` and `#print`)
  - `show_on_screen`: puts formulas and Lean code in the tutor panel (symbols are not read aloud)
  - `go_to`: moves the screen to the next or previous step, the overview, another step, or another lesson
  - It answers from the screen first, then the lessons, then general knowledge, and says so when the lessons do not cover it.
- **Audio.** `native/duplex` (Swift; `npm run build:native`, or built automatically on first use) uses macOS voice processing to cancel echo, so the microphone does not pick up the tutor's own voice. The terminal app needs microphone permission.
- **What is sent.** During a conversation, the microphone audio and whatever the tools read from the screen and lessons go to Google's Gemini API. The key is sent in a header (`x-goog-api-key`), never in a URL. Audio is not saved.
- Without a key, or with `LPL_LIVE=0`, `Ctrl+R` stays push-to-talk input. `LPL_LIVE_MODEL` and `LPL_LIVE_VOICE` change the model and voice.

## Read aloud with Gemini

The app can read aloud with Gemini TTS (`gemini-3.8-flash-tts`, voice Charon). `Ctrl+O` turns reading on and off.

```sh
cp .env.example .env.op      # contains only 1Password references (op://…); .env.op is git-ignored
# set GEMINI_API_KEY= in .env.op to the reference of your own 1Password item
plens --gemini               # = --secrets <repo>/.env.op (read with op read at startup)
```

How the key is handled:

- **Keys never go into the public repository.** The API key is read from 1Password with `op read` at startup and kept only in the process's memory.
  - It is not put in the environment, so child processes such as claude, codex, and lake never get it.
  - It is never written to files, command arguments, or logs.
  - It is sent to Gemini in a header (`x-goog-api-key`), never in a URL.
  - If an error message contains the key, it is masked.
- **Why not `op run`.** `op run` captures output through a pipe. The TUI then cannot see the terminal, and the screen breaks.
- **References stay local too.** `op://` references name your vault and item, so `.env.op` stays on your machine. The repository has only the template `.env.example`.
- **Checks before commit and push.** gitleaks runs in the `.githooks/` pre-commit and pre-push hooks and blocks any secret it finds. `npm install` (prepare) or `git config core.hooksPath .githooks` enables the hooks. `npm run secrets:scan` scans everything.

What is sent, and the alternatives:

- **What is sent.** Only the text being read, to Google's Gemini API. The tutor panel shows where it goes. Audio is played from a temporary file, which is deleted right away.
- **Without a key.** Without a key, or with `LPL_TTS=say`, the app reads with macOS `say` on your machine.
- **Changing the voice.** `LPL_GEMINI_VOICE`, `LPL_GEMINI_TTS_MODEL`, and `LPL_GEMINI_STYLE` change the voice, model, and speaking style.

## Settings for voice and AI

| Environment variable | Meaning | Default |
| --- | --- | --- |
| `LPL_LANG` | `en` reads the English lessons (`lesson.en.json`); the tutor answers in the learner's language | `ja` |
| `LPL_TUTOR` | `claude` / `codex` / `fixed` (fixed hints) | claude if present, else codex, else fixed |
| `LPL_CLAUDE_MODEL` | passed to `claude -p --model` | claude's own setting |
| `LPL_CODEX_MODEL` | passed to `codex exec -m` | codex's own setting |
| `LPL_CLAUDE_BIN` / `LPL_CODEX_BIN` | where the CLIs are | `claude` / `codex` |
| `LPL_TUTOR_TIMEOUT_MS` | how long to wait for a reply | 180000 |
| `LPL_VOICE` | `whisper` turns off on-device speech recognition | on-device recognition |
| `LPL_MIC_NAME` | part of the microphone name for on-device recognition (for example `EMEET`; list with `native/bin/lpl-listen --list-devices`) | system default input |
| `LPL_VOICE_LOCALE` | language for on-device recognition | `ja-JP` |
| `LPL_MIC` | recording device for whisper (ffmpeg avfoundation) | `:default` |
| `LPL_WHISPER_MODEL` | transcription model | `small` |
| `LPL_SAY_VOICE` | macOS `say` voice | `Kyoko` |
| `LPL_LEAN_SERVER` | `0` does not start the resident Lean (practice checks stop working) | on |
| `LPL_LEAN_TIMEOUT_MS` | time limit for one resident-Lean check (Lean restarts past it) | 90000 |
| `LPL_MATH_IMAGES` | `1` forces formula images, `0` forces text (figures follow this) | images on supported terminals |
| `LPL_CELL_ASPECT` | width ÷ height of one terminal cell, used to size figures | 0.5 |
| `LPL_FIGURE_FONTS` | extra font files for figures, separated by `:` | Hiragino / Noto Sans CJK and STIX Two Math if found |
| `LPL_TMATH_BIN` | where `tmath` is | `tmath` |
| `LPL_MATH_FG` | color of formula images (`#rrggbb`) | `#f0b4ff` |
| `LPL_MOUSE` | `0` turns off mouse reporting | on |
| `LPL_DATA_DIR` | where chats, generated lessons, and progress are saved | `~/.local/share/lean-proof-lens` |

### What is sent

Data is sent only while claude or codex is the selected tutor. It goes through the CLI to Anthropic or OpenAI, and the tutor panel always shows where it goes:

- the question
- the selected step's Lean code and proof states
- the lesson text
- the last two exchanges

Fixed hints send nothing.

### Voice

The first choice is macOS on-device speech recognition (Speech's SpeechAnalyzer).

- `native/listen/listen.swift` is built with `swiftc` on first start (or with `npm run build:native`).
- Partial text appears within 0.1–0.5 seconds.
- Lesson vocabulary is passed as hints, and common recognition errors are fixed in `src/core/speech.ts`.
- The first time, macOS asks for microphone permission for the terminal.

Without the helper, the app records with ffmpeg and transcribes locally with whisper, after you stop speaking. Either way, audio is never sent anywhere or saved. The whisper temporary file is deleted right away.

### Saved locally

Chats and the Lean examples from them are saved in `~/.local/share/lean-proof-lens/chats/<start time>/` (`chat.jsonl` and `examples/<n>.lean`). Audio is not saved.

Nothing is kept on the vendors' CLI side: claude runs with `--no-session-persistence`, and codex with `--ephemeral`.

### How the AI is called

The AI is called with `claude -p --json-schema … --tools "" --system-prompt …` or `codex exec --sandbox read-only --output-schema …`.

- Both run in an empty temporary folder, with no tools.
- Replies come back as schema-checked JSON.
- The cited step IDs and any suggested screen moves are validated before use.

### Without AI

Fixed hints, written by a person for each lesson and labelled "not AI", work without any AI. Keeping the lesson and the screen in sync also works without AI. If an AI call fails, the app shows why and continues with fixed hints.

### The AI's Lean examples

When a reply contains Lean code, the app first rejects dangerous commands: `#eval`, `IO`, `set_option`, `sorry`, custom `axiom`s, and imports other than Mathlib. The rest is run with the local Lean.

If Lean accepts the code, `o` opens it step by step. Goals and hypotheses come from Lean's output, while formulas and explanations are labelled "AI explanation, unverified". An AI reply alone is never treated as proved.

## Lessons

| Field | Course | ID | Content | Lean |
| --- | --- | --- | --- | --- |
| Sets and topology | Getting used to Lean with logic and sets | `logic-imp` | Propositions and proofs: → with intro and exact, syllogism | `Imp.lean` |
|  |  | `logic-and-or` | And / or: obtain, constructor, rcases, left/right | `AndOr.lean` |
|  |  | `intro-inter-subset` | First steps: A ∩ B ⊆ A (intro, exact, `.1`, example) | `Intro.lean` |
|  |  | `de-morgan` | (A ∪ B)ᶜ = Aᶜ ∩ Bᶜ via ext, rewriting membership, and both directions; the dual law shows where excluded middle is needed | `DeMorgan.lean` |
|  |  | `quantifiers` | ∀ and ∃: intro, h x, use, obtain | `Quant.lean` |
|  | Introduction to sets and topology | `subset-trans` | Transitivity of ⊆: take an element and carry it along | `SubsetTrans.lean` |
|  |  | `set-distrib` | Distributive law A ∩ (B ∪ C) = (A ∩ B) ∪ (A ∩ C) (ext, case split with rintro, Or.inl/inr) | `Distrib.lean` |
|  |  | `preimage-ops` | Preimages preserve ∩ and complements (unfold with show, close with Iff.rfl) | `Preimage.lean` |
|  |  | `image-mono` | Images preserve ⊆ (open ∃ with obtain, give the witness with refine) | `ImageMono.lean` |
|  |  | `injective-comp` | A composition of injections is injective (working backwards with apply) | `InjComp.lean` |
|  |  | `open-inter` | The intersection of two open sets: `hs.inter ht` and the axiom `isOpen_inter`; twice for three sets | `Topology.lean` |
|  |  | `open-union` | A union of open sets is open: the axiom isOpen_sUnion applied to U ∪ V = ⋃{U, V}; arbitrary unions | `OpenUnion.lean` |
|  |  | `closed-sets` | Closed = complement is open; the complement of an open set is closed; two closed sets intersect in a closed set (De Morgan) | `ClosedSets.lean` |
|  |  | `continuous-comp` | A composition of continuous maps is continuous (take preimages of open sets twice) | `ContComp.lean` |
|  |  | `ball-open` | Open balls in a metric space are open (ε = r − d(y, x), triangle inequality with calc) | `BallOpen.lean` |
| Numbers and equations | Equations, numbers, and induction | `rewrite-calc` | rw, calc, ring | `Rewrite.lean` |
|  |  | `even-add` | even + even is even (reading Even as ∃) | `EvenAdd.lean` |
|  |  | `induction-sum` | 2·(0+1+…+n) = n(n+1) by induction | `InductionSum.lean` |
| Statistics | Descriptive statistics | `speed-zones` | Formula page: the zone formula b_k ≤ v < b_{k+1}; where boundary values go and that neighbouring zones do not overlap, in Lean | `SpeedZones.lean` |
|  | Multivariate analysis | `fisher-lda` | Formula page: what the numerator and denominator of Fisher's J(w) mean; the bound (Cauchy–Schwarz) and its attainment at w = S_W⁻¹(μ₁ − μ₀), in Lean | `Fisher.lean` |
|  | Bayesian statistics | `metropolis-hastings` | Formula page: each part of the acceptance probability α (the ratio of π, the correction for q, the min); 0 < α ≤ 1 and detailed balance in Lean, and a seeded chain that approaches π | `Metropolis.lean` |
|  |  | `wishart` | The Wishart density read part by part (formula lens): the trace inside exp and the p = 1 case (a gamma density) are proved in Lean; the other parts are tied to Mathlib definitions or checked with random numbers | `Wishart.lean` |
| Linear algebra | Linear maps | `linear-map` | Formula page: f(au + bv) = a f(u) + b f(v); a grid figure, and f(0) = 0 and "the kernel is closed under addition" in Lean | `Linear.lean` |
| Calculus | Derivatives | `deriv-square` | Formula page: (x²)' read as the limit of the difference quotient; the route (quotient = 2x + h → 2x) line by line in Lean, a value table and secants; the product rule as another route | `DerivSquare.lean` |
|  |  | `deriv-linear` | Formula page: (a f + g)' = a f' + g'; the route of the example (3x² + x)' = 6x + 1 in Lean, and a table of difference quotients | `DerivLinear.lean` |
| Optimization | Minimum and maximum | `quad-min` | Formula page: the route of completing the square, x² − 2x = (x − 1)² − 1 ≥ −1, in Lean | `QuadMin.lean` |
|  |  | `product-max` | Formula page: the route of ab = ((a+b)/2)² − ((a−b)/2)² ≤ ((a+b)/2)² in Lean | `ProductMax.lean` |

Course 4 is a sample written from scratch with standard material. It does not follow the chapters or text of any particular book, and lessons will be added little by little.

Every public lesson has a Japanese version (`lesson.json`) and an English version (`lesson.en.json`). `test/lessonLang.test.ts` checks two things:

- The English version has the same IDs, step IDs, TeX fragment IDs, and Lean declarations as the Japanese one.
- No Japanese is left in the English text.

The axiom check shows that `compl_union_eq` uses only `propext` and `Quot.sound`, not `Classical.choice`. `compl_inter_eq` uses `Classical.choice` because of `by_cases`. The axioms of each theorem are shown below the Lean panel.

### Adding a lesson

1. Write the theorem in `lean/LeanProofLens/Lessons/<Name>.lean` and put `-- @step <stepId>` on the line before each step.
   - A step runs from one marker to the next marker, or to the end of the declaration. A step may span several lines and tactics.
   - A marker can share a line with a bullet: `· -- @step …`.
   - Every tactic must belong to some marker.
2. Add the import to `lean/LeanProofLens.lean` and run `npm run lean:build`.
3. Write `content/lessons/<lesson id>/lesson.json` (the `LessonContent` type in `src/core/types.ts`), and `lesson.en.json` with the same skeleton for English.
   - `course`, `learn`, `prerequisites`, and `minutes` appear in the library.
   - `parts[].decl` is the theorem's full name, or `example@<line>` for an example.
   - Each entry in `steps[]` has a step ID, TeX fragment IDs, diagram region IDs, what changed, why it is valid, the syntax, and fixed hints.
   - Diagrams are `venn` (regions `outside` `a` `b` `ab`), `bars` (regions `zone<i>` and `edge:<value>`), or `none`.
4. Create `content/generated/<lesson id>.proof.json` with one of these commands. Either exits with code 1 if verification fails.
   - `npm run lean:extract -- --server <lesson id>…` runs them all with the resident Lean, loading Mathlib once.
   - `npm run lean:extract -- <lesson id>` runs one lesson.
5. Run `npm test`. Loading stops if a step ID is missing or extra between the lesson and the Lean file, or if a TeX fragment or diagram region does not exist.

### Formula pages (everything that is not a theorem: lessons for understanding a formula)

Lessons come in two forms. If the goal is to prove a theorem, the theorem is proved step by step in Lean as before. If the goal is to understand what a formula means (much of statistics, calculus, linear algebra and optimization), the lesson is a formula page. Such a lesson adds `formulas` to `lesson.json`, one page per formula.

The main axis of a formula page is the **derivation**: the steps that rewrite the construction or definition into the formula. The overview shows, from top to bottom:

1. the formula, with the part made by the opened step or selected part coloured
2. the derivation steps (`route`): each step's name, its certainty mark, and the formula it yields, one line each
3. why this formula (`why`): a table of questions with one-line answers
4. the parts table (`factors`)

Opening a step shows a card at a readable width. Under the card, "この段が使うもの" lists what the step uses, opened in place with the same keys as a theorem step: related steps and parts (`refs`), terms in the text, and Lean steps and names. Terms are listed automatically when a word from the glossary `src/core/mathTerms.ts` appears; opening one shows its definition, explanation, examples and non-examples. It reads, in order: why the step is needed, the rewrite (one step per line, formulas on their own lines), the step in one sentence, numerical checks, certainty, and related parts and steps. On a step proved in Lean, the Lean steps open below it one by one. Opening a question shows the answer, its points one sentence each, and the steps it comes from.

| Mark (`evidence`) | Meaning | What opens |
| --- | --- | --- |
| Proved in Lean (`proved`) | a Lean theorem proves exactly that step or part (`decls`) | the step card and the theorem's steps |
| Checked numerically (`sampled`) | a seeded random experiment, a value table, or a numerical derivative matches the formula | the step card with figures or tables, and a note that it is not proved |
| Definition (`definition`) | tied to Mathlib names (`names`) | the reading, and the names to open with `#check` and `#print` |
| Explanation only (`explained`) | words only | the reading and a note that it is not proved |

- `route[]` (derivation steps, required): `title` (step name), `expr` (the formula it yields), `why` (why the step is needed), `steps` (`{ say }` and `{ eq }` lines, one step per line), `summary` (one sentence), `figureIds` (numerical checks), `refs` (related parts and steps). `tex` colours the part of the formula the step produces.
- `why[]` (at least two questions): `{ q, a, points, refs }`, with answers pointing into the derivation.
- `factors[]` (parts): `expr`, `tex`, `means`, `why` (one line). `refs` points to the steps that produce the part; `children` nests parts.
- `formulas[].decls` lists the theorems on the page; each is referenced by a step or a part.
- The paper derivation and the Lean proof must follow the same route. When they differ, add a small Lean lemma that follows the step. Steps too heavy to prove in Lean (matrix decompositions, Jacobians) are checked numerically, with the figure kinds `bartlett`, `jacobian`, `values`, `mcmc` and others.
- Loading stops if there are no derivation steps, a step lacks title, why, steps or summary, there are fewer than two questions, a part lacks why, a ref points nowhere, a proved item has no theorem, a numerically checked item has no figure, or a part's TeX is not in the formula.

`wishart` (ten steps from the construction to the density: QR, the Bartlett decomposition, and the Jacobian of the change of variables) and `deriv-square` (from the difference quotient to the derivative) are the examples. The rules for making lessons are in `.claude/skills/lesson-authoring/SKILL.md`, and making a lesson from the chat follows the same rules. Lessons that follow a commercial book go in `content/private/`, which is not committed.

The TeX, diagrams, and prose are written by people and are not formally verified. On screen, only the before/after proof states are marked as Lean's output.

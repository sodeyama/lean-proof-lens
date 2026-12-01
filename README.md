# Lean Proof Lens

English | [日本語](README.ja.md)

A learning tool for reading Lean 4 proofs one tactic at a time, side by side with the paper proof (formulas, diagrams, and prose).
The goal is not to have an AI write proofs for you. It is for you to be able to explain, in your own words, what each Lean step does in the paper proof.

The main program is a **terminal UI (TUI)**, started with the `plens` command. A web version is planned. The code is split into layers that share `src/core`, and only the API server (`npm run serve`) exists so far.

The basic loop:

1. Ask a question by voice or chat.
2. The tutor explains it on the stage on the left (formulas, Lean, and how the proof state changes).
3. A check question asks you to put it in your own words.

> **Language.** Every public lesson comes in Japanese (`lesson.json`) and English (`lesson.en.json`). Start with `plens --lang en` to read the English lessons; the tutor then answers in the language you use. The on-screen interface text (menus, key hints, notices) is still Japanese.

```
De Morgan's law  Verified by Lean  ●●●●●●●●●●●  5/19
Theorem  (A ∪ B)ᶜ = Aᶜ ∩ Bᶜ
Step 5/19  Split "and" into two goals                       │ Tutor  AI (claude)
 Lean                     │ Paper proof                     │ You  Why are there two goals now?
┃ 29   constructor        │ To prove "x ∉ A and x ∉ B",    │ AI  Proving "and" means proving both…
                          │ prove each part separately.     │ ┌ Check question
── How this step changed what we must show                  │ │ Which part of h proves the first goal?
  before ⊢ x ∉ A ∧ x ∉ B (gone)   after ⊢ x ∉ A   ⊢ x ∉ B   │ └ Answer by voice or text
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
plens --gemini               # read aloud with a Gemini voice (see "Read aloud with Gemini")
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

- **Stage** (left two thirds): the Lean proof and the paper proof side by side, then the before/after proof state, the Lean words used, how to read the step, and the definitions that appear in it.
- **Tutor** (right third): always visible, with the conversation, check questions, and the input box.

Below 100 columns, the tutor moves under the stage. You can always type in the input box; there is no separate browsing mode.

| Action | Keys / input |
| --- | --- |
| Ask | Voice (`Ctrl+R`) or type and press `Enter`. "Next step", "go back one", and "highlight the diagram" are treated as commands; anything else is a question |
| Talk | Hold `Ctrl+R` while you speak and release it. A gap in key repeat counts as release. A single press stops automatically after silence. The words appear in the input box as you speak. Commands run at once; questions wait for you to press `Enter`, because they are sent to an external AI |
| Next / previous | `→` / `←` when the input box is empty. These move by explanation stage during an explanation and by step otherwise. `Ctrl+N` / `Ctrl+P` also move by step |
| Pick a Lean line | `↑` `↓` when the input box is empty. This moves to the step on that line |
| Explain this step | `Ctrl+E`. The stage explains in stages and ends with a check question |
| Write it yourself | `Ctrl+W` turns the stage into a practice editor. `Ctrl+T` asks the tutor to review what you wrote |
| Answer a check question | While a check question is shown, your next message counts as the answer. The tutor does not grade it; it points out gaps. `Esc` skips the question |
| Make a lesson | Say or type "make a lesson on …" (see "Making lessons from chat") |
| Lesson library | `Tab`. Choose with `↑` `↓`, and press `Enter` to continue where you left off |
| Read aloud | `Ctrl+O` turns reading on or off. Turning it off also stops speech in progress. You can also say or type "読み上げを止めて" / "読み上げオン", or `/speak on` / `/speak off`. While it is on, the app reads each step as you move, each explanation stage, and each reply |
| Deep dive | `Ctrl+K` lists the definitions, theorem names, and tactics in the current step. Choosing one shows the paper definition, its statement in Lean (from `#check` on the resident Lean), and a short meaning. If a lesson proves that theorem step by step, `Enter` jumps to it |
| Mouse | Click a row of the Lean or paper proof to go to that step. Click rows in the deep dive and the library to select them, and click again to open. The wheel moves between steps. While the mouse is on, hold Option (Shift in some terminals) and drag to select text. `LPL_MOUSE=0` turns the mouse off |
| Close | `Esc` closes things in this order: clear input, close the explanation, skip the check question, stop writing |
| Other | `?` (with an empty input box) shows the key list. `Ctrl+G` follows a suggested move. `/tutor claude`, `/go 3`, `/diagram outside`. `Ctrl+C` quits |

### Definitions

In the library, each lesson is followed by 📖 rows for the definitions it uses. For example, "Intersection of two open sets" is followed by topological space and open set.

- Selecting a 📖 row shows the paper definition on the right.
- `Enter`, or a second click, opens the definition page. It has the paper definition, a plain explanation, examples and non-examples, the Lean names, and the lessons that use it.
- The learning screen also shows the definitions that appear in the current step.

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
| `LPL_MATH_IMAGES` | `1` forces formula images, `0` forces text | images on supported terminals |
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

| Course | ID | Content | Lean |
| --- | --- | --- | --- |
| 1. Logic and sets | `logic-imp` | Propositions and proofs: → with intro and exact, syllogism | `Imp.lean` |
| | `logic-and-or` | And / or: obtain, constructor, rcases, left/right | `AndOr.lean` |
| | `intro-inter-subset` | First steps: A ∩ B ⊆ A (intro, exact, `.1`, example) | `Intro.lean` |
| | `de-morgan` | (A ∪ B)ᶜ = Aᶜ ∩ Bᶜ via ext, rewriting membership, and both directions; the dual law shows where excluded middle is needed | `DeMorgan.lean` |
| | `quantifiers` | ∀ and ∃: intro, h x, use, obtain | `Quant.lean` |
| 2. Equations, numbers, induction | `rewrite-calc` | rw, calc, ring | `Rewrite.lean` |
| | `even-add` | even + even is even (reading Even as ∃) | `EvenAdd.lean` |
| | `induction-sum` | 2·(0+1+…+n) = n(n+1) by induction | `InductionSum.lean` |
| 3. Functions, topology, statistics | `injective-comp` | A composition of injections is injective (working backwards with apply) | `InjComp.lean` |
| | `open-inter` | The intersection of two open sets: `hs.inter ht` and the axiom `isOpen_inter`; twice for three sets | `Topology.lean` |
| | `speed-zones` | A bar chart of synthetic speeds split into half-open zones: boundary values and disjoint neighbouring zones | `SpeedZones.lean` |
| 4. Introduction to sets and topology | `subset-trans` | Transitivity of ⊆: take an element and carry it along | `SubsetTrans.lean` |
| | `set-distrib` | Distributive law A ∩ (B ∪ C) = (A ∩ B) ∪ (A ∩ C) (ext, case split with rintro, Or.inl/inr) | `Distrib.lean` |
| | `preimage-ops` | Preimages preserve ∩ and complements (unfold with show, close with Iff.rfl) | `Preimage.lean` |
| | `image-mono` | Images preserve ⊆ (open ∃ with obtain, give the witness with refine) | `ImageMono.lean` |
| | `open-union` | A union of open sets is open: the axiom isOpen_sUnion applied to U ∪ V = ⋃{U, V}; arbitrary unions | `OpenUnion.lean` |
| | `closed-sets` | Closed = complement is open; the complement of an open set is closed; two closed sets intersect in a closed set (De Morgan) | `ClosedSets.lean` |
| | `continuous-comp` | A composition of continuous maps is continuous (take preimages of open sets twice) | `ContComp.lean` |
| | `ball-open` | Open balls in a metric space are open (ε = r − d(y, x), triangle inequality with calc) | `BallOpen.lean` |

Course 4 is a sample written from scratch with standard material. It does not follow the chapters or text of any particular book, and lessons will be added little by little.

Every public lesson has a Japanese version (`lesson.json`) and an English version (`lesson.en.json`). `test/lessonLang.test.ts` checks two things:

- The English version has the same IDs, step IDs, TeX fragment IDs, and Lean declarations as the Japanese one.
- No Japanese is left in the English text.

The axiom check shows that `compl_union_eq` uses only `propext` and `Quot.sound`, not `Classical.choice`. `compl_inter_eq` uses `Classical.choice` because of `by_cases`. The axioms of each theorem are shown below the Lean panel.

### Lessons kept out of git (content/private)

Some lessons have copyright concerns, such as a curriculum that follows a commercial book's chapters. Personal lessons are in the same position. Both go in places that are already listed in `.gitignore`. The app and the extraction scripts load them the same way as public lessons, and only the framework (code) is committed.

| Location | Contents |
| --- | --- |
| `content/private/courses/*.json` | curricula: chapters, sections, and finished or planned lessons, in the shape defined in `src/core/curriculum.ts` |
| `content/private/lessons/<id>/lesson.json` | lesson text |
| `content/private/generated/<id>.proof.json` | proof data extracted from Lean (`npm run lean:extract -- --server <id>`) |
| `lean/LeanProofLens/Private/*.lean` | the lessons' Lean (`leanFile` is `LeanProofLens/Private/…`) |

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

The TeX, diagrams, and prose are written by people and are not formally verified. On screen, only the before/after proof states are marked as Lean's output.

## Architecture (layers ready for a web version)

```
lean/                 Lean 4.30.0 + Mathlib v4.30.0 (pinned to a commit in lake-manifest)
  Extract.lean        walks the InfoTree and emits tactic ranges, goals before/after, messages, and axioms as raw JSON
src/core/             no dependency on display or runtime (does not import Node APIs, ink, or react; tested)
  types.ts            lesson and proof data types
  proofData.ts        raw → ProofData conversion and validation; the boundary with Lean
  lesson.ts           joins lessons and proof data by step ID; line ↔ step mapping
  state.ts            shared selection state and conversation (pure reducer)
  commands.ts         voice/text → allow-listed commands, questions, or clarifications
  tutor.ts            building tutor requests, validating replies, fixed hints
  generated.ts        pre-checks for the AI's Lean examples and conversion into lessons
  tex.ts diagram.ts   TeX→Unicode for terminals and the diagram model (KaTeX and SVG on the web)
src/node/             Node only: running lake, loading lessons, the claude/codex CLIs, recording and transcription
src/tui/              the ink (React) TUI
src/server/           web API (127.0.0.1 only; no web UI yet)
bin/plens.mjs         the plens command
```

Plans for the web version:

- **The browser.** It can run screen sync, command parsing, and fixed hints with only `src/core` and the lesson data from `GET /api/lessons/:id`. It needs neither Lean nor an AI.
- **The tutor API.** `POST /api/tutor` takes only a lesson ID, a step ID, and a question.
  - The server builds the request from verified data and does not trust goals sent by the browser.
  - API keys and CLIs stay on the server.
- **Verifying the AI's Lean (`/api/verify`).** This is off by default.
  - To expose it, run it as a separate service, such as a container without network access.
  - The current pre-check is a deny list and is not a sandbox.
- **Voice.** It would move to browser recording plus server-side transcription, which is the role `src/node/voice.ts` plays now.

## Open source we looked at

| Project | Status |
| --- | --- |
| SubVerso (first candidate) | Not used and not evaluated. Our own extractor (`lean/Extract.lean`, about 110 lines) reads Lean's `InfoTree` directly and already gets ranges, states, and axioms. Switching would mean adding a converter in `src/core/proofData.ts`; the UI keeps `ProofData` |
| Verso Blueprint | Only the idea of linking formulas and Lean by ID; no code used |
| ProofWidgets / lean4web | Not used (candidates for diagram widgets and a live editor later) |
| LeanTutor (paper), Hydor | Only the ideas of "hints without the answer" and "push to talk, confirm the transcript" |
| Dependencies | Mathlib (Apache-2.0); ink, react, string-width, tsx (MIT) |

## Not implemented yet

- The on-screen interface text (menus, key hints, notices) is only in Japanese. Lessons are available in English.
- The practice editor only edits the body of one theorem's proof. You cannot write statements or lemmas yourself, and there is no range selection or undo.
- Practice checks give only tactic ranges and states. They are not linked to TeX or diagrams the way lessons are.
- There is no web version that runs arbitrary Lean on a server, and no live editor (such as lean4web).
- There is no web UI (KaTeX, SVG Venn diagrams, and bar charts). Only the API and core exist.
- There is no always-on recording. Voice input works only on macOS.
- The statistics material has no means or tests yet. Frequency counting is done in TypeScript and not verified in Lean.
- The topology diagrams reuse Venn diagrams. The circles are only intuition and are labelled as not a proof.

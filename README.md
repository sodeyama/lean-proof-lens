<div align="center">

# Lean Proof Lens

**Read Lean 4 proofs one step at a time, side by side with the paper proof.**

A terminal app for learning mathematics and Lean together, with a tutor you can talk to.

[Quick start](#quick-start) · [Guide](docs/guide.md) · [Lessons](docs/guide.md#lessons) · [日本語](README.ja.md)

<img src="docs/assets/read-a-proof.gif" alt="Reading De Morgan's law: each Lean step opens next to its line of the paper proof" width="880">

</div>

## Why

Mathematics is moving into Lean. More and more proofs are written in Lean and checked by it, and once AI writes proofs, Lean, not a human reader, decides whether they are right.

So it pays to understand mathematics in Lean's form. Lean has no "clearly". Every step states what it assumes and what it proves, and the gaps a paper proof skips are all filled in.

But Lean alone does not teach you the mathematics. Lean Proof Lens puts the paper proof and the Lean proof side by side, one step at a time, so you can say in your own words what each step does on paper. It is not for having an AI write proofs for you. It is for reading the proofs AI and people write, and judging them yourself.

## Features

- **Proof lens** — each Lean step sits next to its sentence of the paper proof. Open any step, lemma, definition or hypothesis in place, as deep as you like.
- **Formula pages** — for formulas you want to *understand* (statistics, linear algebra, calculus, optimization): the derivation step by step, "why" questions, and a mark on every step that says how sure it is: proved in Lean, checked numerically, or explanation only.
- **Beautiful math in the terminal** — with [terminal-math](https://github.com/sodeyama/terminal-math), every formula is typeset from its TeX and every graph or diagram is drawn as a crisp image, right in the terminal (Ghostty, kitty). Elsewhere it falls back to Unicode text.
- **Lean is the source of truth** — goals and hypotheses come from Lean 4 and Mathlib, never from the AI.
- **Voice tutor** — talk with Gemini Live in real time. It reads the screen and searches the lessons before answering, and you can talk over it to stop it.
- **Write it yourself** — a practice editor checked by a resident Lean server.
- **Make lessons from chat** — ask for a lesson; the AI drafts it, Lean checks it, and only lessons Lean accepts are kept.
- **Keyboard first** — vim keys (`hjkl`, `gg`, `G`) with the `Ctrl` shortcuts kept, plus mouse.

<div align="center">
<img src="docs/assets/follow-a-derivation.gif" alt="A formula page: the derivative of x² derived from the difference quotient, with the secant graph, a value table and the tangent" width="880">
</div>

## Quick start

```sh
git clone https://github.com/sodeyama/lean-proof-lens && cd lean-proof-lens
npm install && npm link       # installs the plens command
plens --lang en               # the lesson library, with English lessons
plens de-morgan --lang en     # open a lesson directly
```

Everything else is optional. Without it, the app still runs; you only lose that one feature (details in the [guide](docs/guide.md#setup)):

| Optional | Adds | Without it |
| --- | --- | --- |
| Lean 4 + Mathlib (`npm run lean:build`) | checking proofs you write, verifying the AI's examples | every lesson still reads: steps and states are pre-extracted |
| [terminal-math](https://github.com/sodeyama/terminal-math) | formulas typeset from TeX, graphs as images (Ghostty, kitty) | formulas and figures as Unicode text |
| `claude` or `codex` on your PATH | an AI tutor, and making lessons from chat | fixed hints written in the lesson; nothing is sent anywhere |
| a Gemini API key (`plens --gemini`) | the voice tutor (Gemini Live) and Gemini read-aloud | `Ctrl+R` is local push-to-talk, and read-aloud uses macOS `say` |

## Keys

| Key | Does |
| --- | --- |
| `j` `k` / `↑` `↓` | choose a row |
| `l` `Enter` / `→` | open it (or close it) |
| `h` `Esc` / `←` | close the innermost level |
| `gg` `G` | first / last row |
| `Tab` | lesson library ⇄ lesson |
| `i` | type a question (`/` for a command) |
| `Ctrl+R` | talk to the voice tutor |
| `?` | all keys |

## Lessons

27 public lessons in Japanese and English: logic and sets, topology, numbers and induction, statistics, linear algebra, calculus and optimization. Theorems are read as Lean proofs. Formulas, such as the Wishart density or the Metropolis–Hastings acceptance probability, are read as derivations. See the [lesson list](docs/guide.md#lessons) and [how to add a lesson](docs/guide.md#adding-a-lesson).

> Japanese is the default. With `--lang en`, the lessons, the interface and the tutor are all in English.

## Privacy

- API keys live in 1Password and are read into memory at startup. They are never written to the repo, files, logs or child processes.
- Questions go to the tutor you choose (Anthropic, OpenAI or Google), and the tutor panel always shows where. Conversations are saved on your machine only, and audio is never saved.

Details: [what is sent](docs/guide.md#what-is-sent), [voice tutor](docs/guide.md#voice-tutor-gemini-live).

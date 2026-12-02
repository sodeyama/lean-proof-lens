/**
 * 一手の前後の状態（Lean の出力）を比べ、何が消えて何が増えたかを印にする（ステージで色分けする）。
 * 比べるのは表記の文字列（Lean の pretty printer の出力）。意味の同値までは見ない。
 */
import { tr } from "./i18n.ts";
import type { Goal, Hyp } from "./types.ts";

export type Mark = "same" | "new" | "gone";

export interface HypView {
  hyp: Hyp;
  mark: Mark;
}

export interface GoalView {
  goal: Goal;
  /** 前の状態では gone（この一手で消えた）・same、後の状態では new（この一手で出た）・same */
  mark: Mark;
  hyps: HypView[];
}

const norm = (s: string) => s.replace(/\s+/g, " ").trim();
const hypKey = (h: Hyp) => `${h.name}:${norm(h.type)}`;

export interface GoalDiff {
  before: GoalView[];
  after: GoalView[];
  /** 一言で（「ゴールが 1 つから 2 つになった」など） */
  summary: string;
}

export function diffGoals(before: Goal[], after: Goal[]): GoalDiff {
  const afterTargets = new Set(after.map((g) => norm(g.target)));
  const beforeTargets = new Set(before.map((g) => norm(g.target)));
  const beforeHyps = new Set(before.flatMap((g) => g.hyps.map(hypKey)));
  const b: GoalView[] = before.map((g) => ({
    goal: g,
    mark: afterTargets.has(norm(g.target)) ? "same" : "gone",
    hyps: g.hyps.map((h) => ({ hyp: h, mark: "same" as Mark })),
  }));
  const a: GoalView[] = after.map((g) => ({
    goal: g,
    mark: beforeTargets.has(norm(g.target)) ? "same" : "new",
    hyps: g.hyps.map((h) => ({ hyp: h, mark: beforeHyps.has(hypKey(h)) ? ("same" as Mark) : ("new" as Mark) })),
  }));
  const newHyps = a.flatMap((g) => g.hyps.filter((h) => h.mark === "new").map((h) => h.hyp.name));
  const parts: string[] = [];
  if (after.length === 0) parts.push(before.length > 0 ? tr("ゴールが閉じた", "the goal is closed") : tr("ゴールなし", "no goals"));
  else if (after.length !== before.length) parts.push(tr(`ゴールが ${before.length} つから ${after.length} つになった`, `${before.length} goal${before.length === 1 ? "" : "s"} became ${after.length}`));
  else if (a.some((g) => g.mark === "new")) parts.push(tr("ゴールの形が変わった", "the goal changed shape"));
  if (newHyps.length > 0) parts.push(tr(`仮定 ${[...new Set(newHyps)].join(", ")} が増えた`, `new hypothesis ${[...new Set(newHyps)].join(", ")}`));
  return { before: b, after: a, summary: parts.join(tr("・", "; ")) || tr("状態は変わらない", "the state is unchanged") };
}

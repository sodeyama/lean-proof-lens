/**
 * カリキュラム（本の章・節に沿った教材の並び）。作成済みの教材と、まだ作っていない「予定」の節を持つ。
 * 予定の節は、教材ページから選ぶと、その topic でチャットの教材づくり（Lean で検証）を始められる。
 * 作った教材は planId でその節に収まる。
 */
import type { Lesson } from "./types.ts";

export interface PlannedLesson {
  id: string;
  title: string;
  /** 教材づくりに渡す頼み */
  topic: string;
}

export interface CurriculumSection {
  n: number;
  title: string;
  lessons: string[];
  planned: PlannedLesson[];
}

export interface Curriculum {
  id: string;
  title: string;
  source: string;
  chapters: { n: number; title: string; sections: CurriculumSection[] }[];
}

export type CurriculumRow =
  | { kind: "chapter"; text: string }
  | { kind: "section"; text: string }
  | { kind: "lesson"; key: string; lessonIndex: number }
  | { kind: "plan"; key: string; plan: PlannedLesson };

export function curriculumRows(c: Curriculum, lessons: Lesson[]): CurriculumRow[] {
  const byId = new Map(lessons.map((l, i) => [l.content.id, i]));
  const byPlan = new Map(lessons.flatMap((l, i) => (l.content.planId ? [[l.content.planId, i] as const] : [])));
  const rows: CurriculumRow[] = [];
  for (const ch of c.chapters) {
    rows.push({ kind: "chapter", text: `第${ch.n}章 ${ch.title}` });
    for (const sec of ch.sections) {
      rows.push({ kind: "section", text: `§${sec.n} ${sec.title}` });
      for (const id of sec.lessons) {
        const i = byId.get(id);
        if (i !== undefined) rows.push({ kind: "lesson", key: `lesson:${id}`, lessonIndex: i });
      }
      for (const p of sec.planned) {
        const i = byPlan.get(p.id);
        rows.push(i !== undefined ? { kind: "lesson", key: `lesson:${lessons[i]!.content.id}`, lessonIndex: i } : { kind: "plan", key: `plan:${p.id}`, plan: p });
      }
    }
  }
  return rows;
}

/** カリキュラムに載っている教材の id（教材ページで、ほかのコースから外すため） */
export function curriculumLessonIds(c: Curriculum, lessons: Lesson[]): Set<string> {
  const ids = new Set(c.chapters.flatMap((ch) => ch.sections.flatMap((s) => s.lessons)));
  const plans = new Set(c.chapters.flatMap((ch) => ch.sections.flatMap((s) => s.planned.map((p) => p.id))));
  for (const l of lessons) if (l.content.planId && plans.has(l.content.planId)) ids.add(l.content.id);
  return ids;
}

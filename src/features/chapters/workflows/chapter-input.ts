import "server-only";
import { loadBrief } from "@/features/brief/server";
import type { ChapterInput, InputPage } from "@/features/chapters/ai/chapter";
import type { CitablePages } from "@/features/chapters/domain/form-check";
import { loadCourseLanguage } from "@/features/ingestion/server";
import { loadSources, type CourseSources } from "@/features/plan/server";
import { failed } from "@/lib/supabase/failed";
import type { Supabase } from "@/lib/supabase/types";

/** A chapter as its workflow reads it. */
export type ChapterRow = {
  id: string;
  owner: string;
  course_id: string;
  text: string;
  previous_text: string | null;
  version: number;
  status: string;
};

export async function loadChapter(
  supabase: Supabase,
  chapterId: string,
): Promise<ChapterRow | null> {
  const { data, error } = await supabase
    .from("chapters")
    .select("id, owner, course_id, text, previous_text, version, status")
    .eq("id", chapterId)
    .maybeSingle();
  if (error) failed("Loading the chapter", error);
  return data;
}

/** The usage scope and trace of a call about a chapter. */
export const callScope = (chapter: ChapterRow, traceName: string) => ({
  studentId: chapter.owner,
  task: "tutoring" as const,
  traceName,
  metadata: { courseId: chapter.course_id, chapterId: chapter.id },
});

/** Everything the chapter's calls read about its KCs, in short references. */
export type ChapterSources = {
  input: ChapterInput;
  sources: CourseSources;
  citable: CitablePages;
};

const RATING_LINE = {
  new: "Says this is new to them.",
  seen: "Says they have seen this before.",
  can_do: "Says they can do this.",
} as const;

/**
 * What is known about the Student before the chapter: what they said
 * instead of the quick questions, or how they answered them, and the
 * Brief's notes.
 */
async function studentLines(
  supabase: Supabase,
  chapter: ChapterRow,
): Promise<string[]> {
  const [session, brief] = await Promise.all([
    supabase
      .from("sessions")
      .select("id, self_rating, question")
      .eq("chapter_id", chapter.id)
      .order("started_at")
      .limit(1)
      .maybeSingle(),
    loadBrief(supabase, chapter.course_id),
  ]);
  if (session.error) failed("Loading the chapter's session", session.error);
  const lines: string[] = [];
  const rating = session.data?.self_rating as keyof typeof RATING_LINE | null;
  if (rating) lines.push(RATING_LINE[rating]);
  const question = session.data?.question?.trim();
  if (question)
    lines.push(`Asked: "${question}". The chapter answers this question.`);
  // A rating replaces the answers to the quick questions.
  if (session.data && !rating) {
    const quick = await supabase
      .from("tasks")
      .select("statement, choices, correct_choice, answers(choice)")
      .eq("session_id", session.data.id)
      .eq("kind", "quick")
      .order("created_at");
    if (quick.error) failed("Loading the quick questions", quick.error);
    for (const task of quick.data) {
      const answer = task.answers[0];
      if (!answer) continue;
      const choices = (task.choices ?? []) as string[];
      lines.push(
        answer.choice === null
          ? `Quick question "${task.statement}": did not know.`
          : `Quick question "${task.statement}": chose "${choices[answer.choice]}", which is ${answer.choice === task.correct_choice ? "right" : "wrong"}.`,
      );
    }
  }
  if (brief?.notes) lines.push(`From the Brief: ${brief.notes}`);
  return lines;
}

/** The chapter's KCs, its Materials through the one reader, and the Student. */
export async function loadChapterSources(
  supabase: Supabase,
  chapter: ChapterRow,
): Promise<ChapterSources> {
  const links = await supabase
    .from("chapter_kcs")
    .select("position, kcs(id, name, description)")
    .eq("chapter_id", chapter.id)
    .order("position");
  if (links.error) failed("Loading the chapter's KCs", links.error);
  const kcs = links.data.flatMap((link) => link.kcs ?? []);
  const [sources, language, student] = await Promise.all([
    loadSources(
      supabase,
      chapter.course_id,
      kcs.map((kc) => kc.id),
    ),
    loadCourseLanguage(supabase, chapter.course_id),
    studentLines(supabase, chapter),
  ]);
  const short = new Map(sources.materials.map((m) => [m.id, m]));
  const pages: InputPage[] = sources.pages.map((page) => {
    const ref = `${short.get(page.materialId)!.short}#${page.page}`;
    return {
      ref,
      materialName: short.get(page.materialId)!.name,
      page: page.page,
      text: page.text,
      pictures: page.pictures.map((picture, index) => ({
        ref: `${ref}/${index + 1}`,
        description: picture.description,
      })),
    };
  });
  const citable = new Map<string, Map<number, number>>();
  for (const page of sources.pages) {
    const name = short.get(page.materialId)!.short;
    if (!citable.has(name)) citable.set(name, new Map());
    citable.get(name)!.set(page.page, page.pictures.length);
  }
  return {
    input: {
      language: language.name,
      kcs: kcs.map(({ name, description }) => ({ name, description })),
      pages,
      exercises: sources.exercises.map(({ statement, oldExam }) => ({
        statement,
        oldExam,
      })),
      student,
    },
    sources,
    citable,
  };
}

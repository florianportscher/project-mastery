import "server-only";
import {
  chapterFile,
  chapterNotesFile,
  chapterPassages,
  notesSchema,
  type ChapterPassage,
} from "@/features/tutoring/domain/chapter";
import {
  chapterGuideFile,
  readGuide,
} from "@/features/tutoring/domain/chapter-guide";
import {
  isOpenPage,
  isTaught,
  newPlaces,
  openDocuments,
  placePages,
} from "@/features/tutoring/domain/course-map";
import {
  figuresSchema,
  type FigurePage,
} from "@/features/tutoring/domain/figures";
import { block } from "@/features/tutoring/domain/marked-text";
import { isWithheld, nextTopic } from "@/features/tutoring/domain/plan";
import {
  isBefore,
  isOpenTask,
  replyCutoff,
  taskWithheld,
  topicStopped,
  type TopicStep,
} from "@/features/tutoring/domain/session";
import { earlierSchema } from "@/features/tutoring/schemas";
import {
  readCourseFiles,
  readFiles,
} from "@/features/tutoring/server/course-files";
import { explainedOverviews } from "@/features/tutoring/server/explained-overview";
import { toConversation } from "@/features/tutoring/server/conversation";
import type { Figure, TaskView, TopicState } from "@/features/tutoring/types";
import { failed } from "@/lib/supabase/failed";
import { createClient } from "@/lib/supabase/server";
import type { Supabase } from "@/lib/supabase/types";

/**
 * How far the Student is in each topic they have begun, and since when they
 * have seen all of its material.
 */
export async function getTopicsBegun(
  supabase: Supabase,
  courseId: string,
): Promise<{ steps: Map<string, TopicStep>; seen: Map<string, string> }> {
  const [{ data, error }, explained] = await Promise.all([
    supabase
      .from("sessions")
      .select("topic, step, materials_seen_at")
      .eq("course_id", courseId)
      .eq("kind", "topic"),
    explainedOverviews(supabase, courseId),
  ]);
  if (error) failed("Loading the topics begun", error);
  return {
    steps: new Map(
      data.map(({ topic, step }) => [
        topic ?? "",
        // A task they asked for afterwards doesn't open it again.
        explained.includes(topic ?? "") ? "solved" : (step as TopicStep),
      ]),
    ),
    seen: new Map(data.map((row) => [row.topic ?? "", row.materials_seen_at])),
  };
}

/**
 * The tasks of a topic, oldest first, each without its solution unless the
 * Student gave it up. Those made from an exam that is kept for the end by now
 * are left out.
 */
export async function getTasks(
  supabase: Supabase,
  courseId: string,
  topicId: string,
  { map, plan }: Awaited<ReturnType<typeof readCourseFiles>>,
): Promise<TaskView[]> {
  const { data, error } = await supabase
    .from("tasks")
    .select(
      "id, kind, text, source, answer, verdict, feedback, earlier, helped, given_up_at, material_ids, created_at, figures",
    )
    .eq("course_id", courseId)
    .eq("topic", topicId)
    .order("created_at");
  if (error) failed("Loading the tasks", error);
  const tasks = data
    .map((row) => ({ ...row, figures: figuresSchema.parse(row.figures) }))
    .filter((row) => !(map && plan && isWithheld(row, map, plan)));
  return Promise.all(
    tasks.map(async (row) => {
      const kind = row.kind as TaskView["kind"];
      const isGivenUp = row.given_up_at !== null;
      return {
        id: row.id,
        kind,
        text: row.text,
        source: row.source,
        answer: row.answer,
        verdict: row.verdict as TaskView["verdict"],
        feedback: row.feedback,
        earlier: earlierSchema.parse(row.earlier),
        helped: row.helped,
        isGivenUp,
        solution:
          isGivenUp && kind !== "explain"
            ? await getSolution(supabase, row.id)
            : null,
        figures: await withPictures(supabase, row.figures),
      };
    }),
  );
}

/** What the Student reads of the prepared solution of a task they gave up. */
async function getSolution(
  supabase: Supabase,
  taskId: string,
): Promise<string | null> {
  const { data, error } = await supabase.rpc("given_up_solution", {
    task_id: taskId,
  });
  if (error) failed("Loading the solution", error);
  return data ? block(data, "SOLUTION") || block(data, "RESULT") || null : null;
}

type SessionRow = {
  step: string | null;
  working: boolean;
  heartbeat_at: string;
  failure: string | null;
};

/**
 * Why nothing goes on by itself, so that the page offers to
 * try again. `task` is the last one.
 */
function failureOf(row: SessionRow, task: TaskView | null): string | null {
  const needsTask = ["try", "explain", "practise"].includes(row.step ?? "");
  const own = task?.kind === row.step ? task : null;
  // The Student can answer, whatever happened before.
  if (needsTask && own && isOpenTask(own)) return null;
  if (row.working) {
    return isBefore(row.heartbeat_at, replyCutoff()) ? topicStopped : null;
  }
  if (row.failure) return row.failure;
  if (needsTask && !own) return taskWithheld;
  const isJudged = own?.verdict !== null || own.isGivenUp;
  return needsTask && !isJudged ? topicStopped : null;
}

/** A topic's page for the signed-in Student, or null when there is none. */
export async function getTopicState(
  courseId: string,
  topicId: string,
): Promise<TopicState | null> {
  const supabase = await createClient();
  const { map, plan } = await readCourseFiles(supabase, courseId);
  const topic = map?.topics.find(({ id }) => id === topicId);
  if (!map || !topic) return null;
  const chapterName = chapterFile(topicId);
  const notesName = chapterNotesFile(topicId);
  const guideName = chapterGuideFile(topicId);
  const [session, questions, { steps, seen }, tasks, files] = await Promise.all(
    [
      supabase
        .from("sessions")
        .select("step, working, heartbeat_at, progress, failure")
        .eq("course_id", courseId)
        .eq("kind", "topic")
        .eq("topic", topicId)
        .maybeSingle(),
      supabase
        .from("sessions")
        .select("working, heartbeat_at, chat")
        .eq("course_id", courseId)
        .eq("kind", "question")
        .eq("topic", topicId)
        .maybeSingle(),
      getTopicsBegun(supabase, courseId),
      getTasks(supabase, courseId, topicId, { map, plan }),
      readFiles(supabase, courseId, [chapterName, notesName, guideName]),
    ],
  );
  if (session.error) failed("Loading the topic's session", session.error);
  if (questions.error) failed("Loading the questions", questions.error);
  const documents = openDocuments(map, plan?.keptParts ?? []);
  const chapter = files[chapterName];
  const passages = chapter === undefined ? null : chapterPassages(chapter);
  const row = session.data;
  const died = row?.working && isBefore(row.heartbeat_at, replyCutoff());
  const next = plan && nextTopic(map.topics, plan, steps, topicId);
  return {
    title: topic.title,
    question: topic.question,
    number: map.topics.indexOf(topic) + 1,
    count: map.topics.length,
    canStart: Boolean(plan?.confirmed),
    step: (row?.step as TopicStep | undefined) ?? null,
    working: Boolean(row?.working) && !died,
    progress: row?.progress ?? null,
    failure: row && failureOf(row, tasks.at(-1) ?? null),
    tasks,
    questions: questions.data
      ? toConversation(questions.data)
      : { working: false, chat: [] },
    chapter: passages && {
      passages,
      notes: notesSchema.parse(JSON.parse(files[notesName] ?? "[]")),
      figures: await figuresOf(supabase, passages, documents),
    },
    guide: readGuide(files[guideName]),
    documents: documents.map(({ materialId, name, closedPages }) => ({
      materialId,
      name,
      closedPages,
    })),
    next: next && { id: next.id, title: next.title },
    newPages: newPlaces(topic, seen.get(topicId)).flatMap((place) => {
      const document = documents.find(({ id }) => id === place.document);
      return document && isOpenPage(document, place.pageFrom)
        ? [
            {
              materialId: document.materialId,
              name: document.name,
              page: place.pageFrom,
              pages: placePages(place),
            },
          ]
        : [];
    }),
    isGone: !isTaught(topic),
  };
}

/** The pages that a chapter shows, with their pictures. */
function figuresOf(
  supabase: Supabase,
  passages: readonly ChapterPassage[],
  documents: ReturnType<typeof openDocuments>,
): Promise<Figure[]> {
  const wanted = passages.flatMap(({ part }) => {
    if (part.kind !== "figure") return [];
    const document = documents.find(({ name }) => name === part.document);
    return document && isOpenPage(document, part.page)
      ? [
          {
            document: part.document,
            page: part.page,
            materialId: document.materialId,
          },
        ]
      : [];
  });
  return withPictures(supabase, wanted);
}

/** Each page with the pictures that stand on it. */
async function withPictures(
  supabase: Supabase,
  pages: readonly FigurePage[],
): Promise<Figure[]> {
  if (pages.length === 0) return [];
  const { data, error } = await supabase
    .from("material_pages")
    .select("material_id, page_number, pictures")
    .in("material_id", [...new Set(pages.map((each) => each.materialId))])
    .in("page_number", [...new Set(pages.map((each) => each.page))]);
  if (error) failed("Loading the figures", error);
  return pages.map(({ document, page, materialId }) => ({
    document,
    page,
    materialId,
    pictures: (data.find(
      (row) => row.material_id === materialId && row.page_number === page,
    )?.pictures ?? []) as Figure["pictures"],
  }));
}

import "server-only";
import {
  openDocuments,
  type CourseMap,
} from "@/features/tutoring/domain/course-map";
import { figuresSchema } from "@/features/tutoring/domain/figures";
import {
  openPassages,
  passagesOutside,
} from "@/features/tutoring/domain/passages";
import {
  isWithheld,
  planForQuestions,
  type Plan,
} from "@/features/tutoring/domain/plan";
import {
  relevantMap,
  setAsideParts,
} from "@/features/tutoring/domain/relevance";
import { readCourseFiles } from "@/features/tutoring/server/course-files";
import { loadChunks } from "@/features/tutoring/server/passages";
import type { Turn } from "@/features/tutoring/workflows/turn-steps";
import { failed } from "@/lib/supabase/failed";
import type { AdminSupabase } from "@/lib/supabase/types";

/**
 * What the steps of `topic-steps.ts` load and share. Every query is scoped to
 * the owner of the session.
 */

export type TopicSession = {
  id: string;
  owner: string;
  courseId: string;
  kind: "topic" | "question";
  topic: string;
  /** Null in a conversation about the topic. */
  step: string | null;
};

export type Values = {
  step?: "chapter" | "helped" | "solved";
  working?: boolean;
  progress?: string | null;
  failure?: string | null;
};

/** The session, if it still waits for this turn; notes what it does now. */
export async function loadTopic(
  admin: AdminSupabase,
  { sessionId, turn }: Turn,
  values: Values = {},
): Promise<TopicSession | null> {
  const { data, error } = await admin
    .from("sessions")
    .update({ ...values, heartbeat_at: new Date().toISOString() })
    .eq("id", sessionId)
    .eq("turn", turn)
    .eq("working", true)
    .select("id, owner, course_id, kind, topic, step")
    .maybeSingle();
  if (error) failed("Loading the topic's session", error);
  if (!data?.topic) return null;
  return {
    id: data.id,
    owner: data.owner,
    courseId: data.course_id,
    kind: data.kind as TopicSession["kind"],
    topic: data.topic,
    step: data.step,
  };
}

/** The end of the turn's work. */
export const done: Values = { working: false, progress: null, failure: null };

export const eventOf = ({ id, owner, courseId, kind }: TopicSession) => ({
  studentId: owner,
  courseId,
  run: { kind, id },
});

export const courseOf = ({ courseId, owner }: TopicSession) => ({
  id: courseId,
  owner,
});

export async function loadCourse(admin: AdminSupabase, session: TopicSession) {
  const { courseId, owner } = session;
  const [{ map, plan: stored }, chunks] = await Promise.all([
    readCourseFiles(admin, courseId),
    loadChunks(admin, courseId, { owner }),
  ]);
  const topic = map?.topics.find(({ id }) => id === session.topic);
  if (!map || !topic) return null;
  const plan =
    session.kind === "question" ? planForQuestions(map, stored) : stored;
  if (!plan) return null;
  // What the Student keeps for the end is in nothing that a call is sent.
  // Nor is what they called not relevant, unless they ask about it.
  const aside = session.kind === "question" ? [] : setAsideParts(map, plan);
  const passages = passagesOutside(
    aside,
    openPassages(map, chunks, plan.keptParts),
  );
  // A page is sent and shown as a whole, so one that also holds a piece of
  // such a part gives no picture.
  const documents = openDocuments(map, plan.keptParts).map((document) => ({
    ...document,
    closedPages: [
      ...document.closedPages,
      ...aside
        .filter(({ place }) => place.document === document.id)
        .map(({ place: { pageFrom, pageTo } }) => ({ pageFrom, pageTo })),
    ],
  }));
  return {
    map,
    /** The map without what is not relevant, to count and to choose from. */
    relevant: relevantMap(map, plan),
    aside,
    plan,
    topic,
    documents,
    passages,
  };
}

/**
 * Whether the Student has a first task to solve alone, also while it is still
 * being looked for or waits for its verdict.
 */
export async function isTaskOpen(
  admin: AdminSupabase,
  { courseId, owner, topic }: TopicSession,
  task: { verdict: string | null } | null,
): Promise<boolean> {
  const { data, error } = await admin
    .from("sessions")
    .select("step")
    .eq("course_id", courseId)
    .eq("owner", owner)
    .eq("kind", "topic")
    .eq("topic", topic)
    .maybeSingle();
  if (error) failed("Loading the topic's session", error);
  return data?.step === "try" && (task?.verdict ?? null) === null;
}

/**
 * The task given last. One made from an exam that the Student keeps for the
 * end since then counts as none.
 */
export const lastTask = async (
  admin: AdminSupabase,
  session: TopicSession,
  course?: { map: CourseMap; plan: Plan },
) => {
  const { data, error } = await admin
    .from("tasks")
    .select(
      "id, text, solution, answer, verdict, mistake, feedback, helped, material_ids, created_at, figures",
    )
    .eq("course_id", session.courseId)
    .eq("owner", session.owner)
    .eq("topic", session.topic)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) failed("Loading the task", error);
  if (!data) return null;
  const task = { ...data, figures: figuresSchema.parse(data.figures) };
  return course && isWithheld(task, course.map, course.plan) ? null : task;
};

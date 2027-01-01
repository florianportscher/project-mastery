import "server-only";
import {
  openDocuments,
  type CourseMap,
} from "@/features/tutoring/domain/course-map";
import { withDecisions } from "@/features/tutoring/domain/exercise-groups";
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
import { earlierSchema } from "@/features/tutoring/schemas";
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
  step?: "chapter" | "practise" | "helped" | "solved";
  working?: boolean;
  progress?: string | null;
  failure?: string | null;
};

/**
 * The session, if it still waits for this turn; notes what it does now. Work
 * ahead of a turn finds it at any time, and notes nothing.
 */
export async function loadTopic(
  admin: AdminSupabase,
  { sessionId, turn, isAhead }: Turn,
  values: Values = {},
): Promise<TopicSession | null> {
  const columns = "id, owner, course_id, kind, topic, step";
  const { data, error } = isAhead
    ? await admin
        .from("sessions")
        .select(columns)
        .eq("id", sessionId)
        .maybeSingle()
    : await admin
        .from("sessions")
        .update({ ...values, heartbeat_at: new Date().toISOString() })
        .eq("id", sessionId)
        .eq("turn", turn)
        .eq("working", true)
        .select(columns)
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
  const [{ map: whole, plan: stored }, chunks] = await Promise.all([
    readCourseFiles(admin, courseId),
    loadChunks(admin, courseId, { owner }),
  ]);
  const topic = whole?.topics.find(({ id }) => id === session.topic);
  if (!whole || !topic) return null;
  const plan =
    session.kind === "question" ? planForQuestions(whole, stored) : stored;
  if (!plan) return null;
  const map = withDecisions(whole, plan);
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

/** Every task of the topic, oldest first. */
async function allTasks(
  admin: AdminSupabase,
  { courseId, owner, topic }: TopicSession,
) {
  const { data, error } = await admin
    .from("tasks")
    .select(
      "id, kind, text, solution, answer, verdict, mistake, feedback, helped, earlier, given_up_at, material_ids, created_at, figures",
    )
    .eq("course_id", courseId)
    .eq("owner", owner)
    .eq("topic", topic)
    .order("created_at");
  if (error) failed("Loading the tasks", error);
  return data.map((task) => ({
    ...task,
    kind: task.kind as "try" | "explain" | "practise",
    earlier: earlierSchema.parse(task.earlier),
    figures: figuresSchema.parse(task.figures),
  }));
}

export type TopicTaskRow = Awaited<ReturnType<typeof allTasks>>[number];

/**
 * The tasks of the topic, without those made from an exam that the Student
 * keeps for the end since then.
 */
export const topicTasks = async (
  admin: AdminSupabase,
  session: TopicSession,
  { map, plan }: { map: CourseMap; plan: Plan },
): Promise<TopicTaskRow[]> =>
  (await allTasks(admin, session)).filter(
    (task) => !isWithheld(task, map, plan),
  );

/** The task given last, or none when that one is withheld. */
export async function lastTask(
  admin: AdminSupabase,
  session: TopicSession,
  course?: { map: CourseMap; plan: Plan },
): Promise<TopicTaskRow | null> {
  const task = (await allTasks(admin, session)).at(-1);
  if (!task) return null;
  return course && isWithheld(task, course.map, course.plan) ? null : task;
}

/** Whether nothing the Student does can change how the task went. */
const isClosed = (task: {
  verdict: string | null;
  given_up_at: string | null;
}) => task.verdict !== null || task.given_up_at !== null;

/**
 * Whether the Student has something to solve or explain alone right now: the
 * task given last, also while its answer waits for the verdict, or one that is
 * still being looked for.
 */
export async function openTask(
  admin: AdminSupabase,
  { courseId, owner, topic }: TopicSession,
  last: Pick<TopicTaskRow, "kind" | "verdict" | "given_up_at"> | null,
): Promise<"given" | "looked for" | null> {
  const { data, error } = await admin
    .from("sessions")
    .select("step, working")
    .eq("course_id", courseId)
    .eq("owner", owner)
    .eq("kind", "topic")
    .eq("topic", topic)
    .maybeSingle();
  if (error) failed("Loading the topic's session", error);
  const step = data?.step ?? "";
  // A Student who left a new task open still has it before them.
  if (last?.kind === "practise" && !isClosed(last)) {
    return "given";
  }
  if (!["try", "explain", "practise"].includes(step)) return null;
  if (last?.kind === step && !isClosed(last)) return "given";
  // After a first try or an explanation the tutor goes on to something else.
  const isComing =
    step === "practise" ? data?.working : step === "try" && last === null;
  return isComing ? "looked for" : null;
}

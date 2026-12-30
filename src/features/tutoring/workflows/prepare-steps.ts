import "server-only";
import type { z } from "zod";
import {
  gapsSchema,
  joinSchema,
  mapGapsCallSettings,
  mapJoinCallSettings,
  mapPartCallSettings,
  mapTasksCallSettings,
  partSchema,
  tasksSchema,
} from "@/features/tutoring/ai/course-map";
import {
  listedPortion,
  outlineCallSettings,
} from "@/features/tutoring/ai/outline";
import {
  knownSections,
  mapText,
  type CourseMap,
  type DraftTopic,
  type JoinedOrder,
  type TaskPlace,
} from "@/features/tutoring/domain/course-map";
import {
  entryText,
  numberedOutline,
  needsPlace,
  placeIds,
  portionsOf,
  questionsOf,
  topicLimit,
  type Entry,
  type ListedPortion,
  type MapPart,
  type Outline,
  type Portion,
  type SourceDocument,
} from "@/features/tutoring/domain/outline";
import {
  answerFile,
  deleteAnswers,
  deleteMapAnswers,
  deletePlan,
  MAP_FILE,
  OUTLINE_FILE,
  readAnswer,
  readCourseFiles,
  writeAnswer,
  writeCourseFile,
} from "@/features/tutoring/server/course-files";
import { recordEvent } from "@/features/tracking/server";
import {
  meteredStream,
  RATE_LIMITED_STEP_RETRIES,
  withOwnSettings,
} from "@/features/usage/server";
import type { AiTask } from "@/lib/ai/models";
import { createAdminClient } from "@/lib/supabase/admin";
import { allRows } from "@/lib/supabase/all-rows";
import { failed } from "@/lib/supabase/failed";
import type { AdminSupabase } from "@/lib/supabase/types";

/**
 * The steps of `prepare-course.ts`. Each runs on the admin client, since no
 * Student is signed in, and starts with `keepAlive`, which finds the owner
 * every query is scoped to and stops an attempt that is no longer the
 * Course's.
 */

export type Preparation = { courseId: string; attempt: number };

/** What a model call came to. */
export type Answer<T> =
  | { kind: "value"; value: T }
  /** The call failed or its answer has the wrong form. */
  | { kind: "useless" }
  | { kind: "limit"; reason: string }
  | { kind: "gone" };

type Course = { id: string; owner: string };

/** The Course, if this attempt still works on it; notes what it does now. */
async function keepAlive(
  admin: AdminSupabase,
  { courseId, attempt }: Preparation,
  progress?: string,
): Promise<Course | null> {
  const { data, error } = await admin
    .from("preparations")
    .update({
      heartbeat_at: new Date().toISOString(),
      ...(progress && { progress }),
    })
    .eq("course_id", courseId)
    .eq("attempt", attempt)
    .eq("status", "running")
    .select("owner")
    .maybeSingle();
  if (error) failed("Loading the preparation", error);
  return data && { id: courseId, owner: data.owner };
}

const eventOf = ({ id, owner }: Course) => ({
  studentId: owner,
  courseId: id,
  run: { kind: "prepare" as const, id },
});

/** The Materials to prepare from, in portions; null when it was superseded. */
export async function startPreparation(run: Preparation): Promise<{
  documents: SourceDocument[];
  portions: Portion[];
} | null> {
  "use step";
  const admin = createAdminClient();
  const course = await keepAlive(admin, run, "Listing what the materials hold");
  if (!course) return null;
  const materials = await admin
    .from("materials")
    .select("id, name")
    .eq("course_id", course.id)
    .eq("owner", course.owner)
    .eq("parse_status", "parsed")
    .order("position");
  if (materials.error) failed("Loading the Materials", materials.error);
  const starts = await allRows("Loading the chunks", (from, to) =>
    admin
      .from("chunks")
      .select("material_id, page_from")
      .eq("course_id", course.id)
      .eq("owner", course.owner)
      .order("id")
      .range(from, to),
  );
  const documents = materials.data.map(({ id, name }, index) => ({
    id: `D${index + 1}`,
    materialId: id,
    name,
  }));
  const portions = documents.flatMap(({ id, materialId }) =>
    portionsOf(
      id,
      starts
        .filter((chunk) => chunk.material_id === materialId)
        .map((chunk) => chunk.page_from),
    ),
  );
  await recordEvent(admin, {
    ...eventOf(course),
    type: "preparation_started",
    data: { materials: documents.map(({ name }) => name) },
  });
  return { documents, portions };
}

/** Lists what some pages of a document hold (task `outline`). */
export async function listPortion(
  run: Preparation,
  { portion, document }: { portion: Portion; document: SourceDocument },
): Promise<Answer<ListedPortion>> {
  "use step";
  const admin = createAdminClient();
  const course = await keepAlive(admin, run);
  if (!course) return { kind: "gone" };
  const { data: chunks, error } = await admin
    .from("chunks")
    .select("page_from, page_to, label, markdown, heading")
    .eq("material_id", document.materialId)
    .eq("owner", course.owner)
    .gte("page_from", portion.pageFrom)
    .lte("page_from", portion.pageTo)
    .order("position");
  if (error) failed("Loading the chunks", error);
  let heading: string | null = null;
  const text = chunks.map((chunk) => {
    const changed = chunk.heading !== heading;
    heading = chunk.heading;
    return [
      `[p. ${chunk.page_from}${chunk.page_to > chunk.page_from ? `-${chunk.page_to}` : ""}, ${chunk.label}]`,
      ...(changed && heading ? [`## ${heading}`] : []),
      chunk.markdown,
    ].join("\n");
  });
  return ask(
    admin,
    course,
    "outline",
    outlineCallSettings(),
    `Document: ${document.name}\n\n${text.join("\n\n")}`,
    listedPortion,
  );
}
listPortion.maxRetries = RATE_LIMITED_STEP_RETRIES;

export async function writeOutline(
  run: Preparation,
  documents: SourceDocument[],
  listed: Array<{ portion: Portion; list: ListedPortion }>,
): Promise<Outline | null> {
  "use step";
  const admin = createAdminClient();
  const course = await keepAlive(admin, run, "Making topics of it");
  if (!course) return null;
  const outline = numberedOutline(documents, listed);
  await writeCourseFile(
    admin,
    course,
    OUTLINE_FILE,
    JSON.stringify(outline, null, 1),
  );
  return outline;
}

const factsText = ({ facts }: Outline) =>
  `FACTS ABOUT THE EXAM\n${facts.join("\n") || "none"}`;

/** The stored outline and the owner, for the steps after `writeOutline`. */
async function outlineOf(admin: AdminSupabase, run: Preparation) {
  const course = await keepAlive(admin, run);
  if (!course) return null;
  const { outline } = await readCourseFiles(admin, course.id);
  return outline && { course, outline };
}

const textsOf = (outline: Outline, of: (entry: Entry) => boolean) =>
  outline.entries
    .filter(of)
    .map((entry) => entryText(entry, outline))
    .join("\n\n");

/** Topics from the sections of one part (task `map_part`). */
export async function mapPart(
  run: Preparation,
  { sections, most, letters }: MapPart & { letters: string },
): Promise<Answer<DraftTopic[]>> {
  "use step";
  const admin = createAdminClient();
  const found = await outlineOf(admin, run);
  if (!found) return { kind: "gone" };
  const { course, outline } = found;
  return ask(
    admin,
    course,
    "map_part",
    mapPartCallSettings(sections),
    `AT MOST ${most} TOPICS\n\n${
      sections.length > 0
        ? `THE SECTIONS OF THIS PART\n\n${textsOf(outline, ({ id }) => sections.includes(id))}`
        : `THERE ARE ONLY TASKS OR SOLUTIONS. Make topics of what they need, without their stories and numbers\n\n${textsOf(outline, needsPlace)}`
    }`,
    (output) =>
      partSchema(sections)
        .parse(output)
        .topics.map((topic, index) =>
          knownSections({ ...topic, key: `${letters}${index + 1}` }, outline),
        ),
  );
}
mapPart.maxRetries = RATE_LIMITED_STEP_RETRIES;

/** One order for the topics of all parts (task `map_join`). */
export async function joinTopics(
  run: Preparation,
  topics: DraftTopic[],
): Promise<Answer<JoinedOrder>> {
  "use step";
  const admin = createAdminClient();
  const course = await keepAlive(admin, run, "Putting the topics in order");
  const { outline } = await readCourseFiles(admin, run.courseId);
  if (!course || !outline) return { kind: "gone" };
  const lines = topics.map((topic) =>
    [
      topic.key,
      topic.title,
      topic.question,
      topic.ability,
      `confused with: ${topic.confusedWith || "-"}`,
      `builds on: ${topic.buildsOn || "-"}`,
      `${topic.sections.length} sections`,
    ].join(" | "),
  );
  const keys = topics.map((topic) => topic.key);
  return ask(
    admin,
    course,
    "map_join",
    mapJoinCallSettings(keys),
    `${factsText(outline)}\n\nAT MOST ${topicLimit(outline)} TOPICS\n\n${lines.join("\n")}`,
    (output) => joinSchema(keys).parse(output),
  );
}
joinTopics.maxRetries = RATE_LIMITED_STEP_RETRIES;

/** The topics that some tasks and solutions belong to (task `map_tasks`). */
export async function placeTasks(
  run: Preparation,
  map: CourseMap,
  taskIds: string[],
): Promise<Answer<Array<TaskPlace & { missing: string }>>> {
  "use step";
  const admin = createAdminClient();
  const course = await keepAlive(admin, run, "Finding what the tasks test");
  const { outline } = await readCourseFiles(admin, run.courseId);
  if (!course || !outline) return { kind: "gone" };
  const isOne = ({ id }: Entry) => taskIds.includes(id);
  const ids = outline.entries.filter(isOne).flatMap(placeIds);
  const topicIds = map.topics.map((topic) => topic.id);
  return ask(
    admin,
    course,
    "map_tasks",
    mapTasksCallSettings(ids, topicIds),
    `THE TOPICS\n${map.topics.map(({ id, title, ability }) => `${id} | ${title} | ${ability}`).join("\n")}\n\nTHE QUESTIONS\n\n${textsOf(outline, isOne)}`,
    (output) => tasksSchema(ids, topicIds).parse(output).questions,
  );
}
placeTasks.maxRetries = RATE_LIMITED_STEP_RETRIES;

/**
 * Places for the sections that no topic took, and topics for the questions
 * that none answers (task `map_gaps`).
 */
export async function fillGaps(
  run: Preparation,
  map: CourseMap,
  unplaced: string[],
  /** Questions next to them that have a topic, but may fit a new one better. */
  near: string[],
  /** What the questions lack, by their ids. */
  missing: Record<string, string>,
  /** Whether an earlier answer passed over them. Else that one, which is
   * stored, would answer this call too. */
  again: boolean,
): Promise<Answer<z.infer<ReturnType<typeof gapsSchema>>>> {
  "use step";
  const admin = createAdminClient();
  const found = await outlineOf(admin, run);
  if (!found) return { kind: "gone" };
  const { course, outline } = found;
  const topicIds = map.topics.map((topic) => topic.id);
  const lines = (ids: string[], note: (id: string) => string) =>
    outline.entries
      .filter(({ type }) => type === "task")
      .flatMap((entry) =>
        questionsOf(entry)
          .filter(({ id }) => ids.includes(id))
          .map(
            ({ id, asks }) =>
              `${id} (${note(id)}, in: ${entry.title}): ${asks}`,
          ),
      )
      .join("\n") || "none";
  const topicOf = (id: string) =>
    map.topics.find(({ tasks }) => tasks.includes(id))?.id ?? "?";
  return ask(
    admin,
    course,
    "map_gaps",
    mapGapsCallSettings(unplaced, topicIds, near),
    `${again ? "An earlier answer passed over these entries. Give each of them a place.\n\n" : ""}THE MAP\n${mapText(map)}\n\nSECTIONS WITHOUT A PLACE\n${textsOf(outline, ({ id }) => unplaced.includes(id) && id.startsWith("S")) || "none"}\n\nQUESTIONS THAT NO TOPIC ANSWERS\n${lines(unplaced, (id) => missing[id] || "?")}\n\nOTHER QUESTIONS OF THE SAME TASKS\n${lines(near, (id) => `now ${topicOf(id)}`)}`,
    (output) => gapsSchema(unplaced, topicIds, near).parse(output),
  );
}
fillGaps.maxRetries = RATE_LIMITED_STEP_RETRIES;

export async function finishPreparation(
  run: Preparation,
  map: CourseMap,
  /** What no topic took in the end, for the record. */
  unplaced: string[],
): Promise<void> {
  "use step";
  const admin = createAdminClient();
  const course = await keepAlive(admin, run);
  if (!course) return;
  await writeCourseFile(admin, course, MAP_FILE, mapText(map));
  // Before the end: once the Course is ready, this step runs no second time.
  // The lists of the Materials stay, for a preparation with new ones.
  await deleteMapAnswers(admin, course);
  await deletePlan(admin, course);
  await endPreparation(admin, run, { status: "ready", failure: null });
  await recordEvent(admin, {
    ...eventOf(course),
    type: "preparation_finished",
    data: { topics: map.topics.length, unplaced },
  });
}

export async function failPreparation(
  run: Preparation,
  reason: string,
  startOver: boolean,
): Promise<void> {
  "use step";
  const admin = createAdminClient();
  const course = await keepAlive(admin, run);
  if (!course) return;
  if (startOver) await deleteAnswers(admin, course);
  await endPreparation(admin, run, { status: "failed", failure: reason });
  await recordEvent(admin, {
    ...eventOf(course),
    type: "preparation_failed",
    data: { reason },
  });
}

async function endPreparation(
  admin: AdminSupabase,
  { courseId, attempt }: Preparation,
  end: { status: "ready" | "failed"; failure: string | null },
): Promise<void> {
  const { error } = await admin
    .from("preparations")
    .update({ ...end, progress: null })
    .eq("course_id", courseId)
    .eq("attempt", attempt);
  if (error) failed("Ending the preparation", error);
}

class CallFailed extends Error {}

/**
 * One call of the preparation with one user message, read by `read`. A good
 * answer is stored, so an attempt after a failure makes only the calls that
 * are missing: a large Course takes over 50. A call that sends something else, such as after a new Material or with a
 * developer's changed settings, is made.
 */
async function ask<T>(
  admin: AdminSupabase,
  course: Course,
  task: AiTask,
  settings: Omit<Parameters<typeof meteredStream>[2], "prompt" | "messages">,
  prompt: string,
  read: (output: unknown) => T,
): Promise<Answer<T>> {
  const call = await withOwnSettings(admin, course.owner, task, {
    ...settings,
    prompt,
  } as Parameters<typeof meteredStream>[2]);
  const file = answerFile(
    task,
    call.model,
    String(call.reasoning),
    String(call.instructions),
    prompt,
  );
  const earlier = await readAnswer(admin, course, file);
  if (earlier !== undefined) {
    try {
      const value = read(earlier.output);
      await recordEvent(admin, {
        ...eventOf(course),
        type: "answer_reused",
        data: { task, call: earlier.call },
      });
      return { kind: "value", value };
    } catch (error) {
      // Stored by a version of the app that asked for another form.
      if (!isInvalid(error)) throw error;
    }
  }
  try {
    const result = await meteredStream(
      admin,
      {
        studentId: course.owner,
        task,
        courseId: course.id,
        run: { kind: "prepare", id: course.id },
        callFailed: (error) => {
          throw new CallFailed(String(error), { cause: error });
        },
      },
      call,
    );
    if (!result.ok) return { kind: "limit", reason: result.reason };
    const output = await result.output.catch((error: unknown) => {
      throw new CallFailed(String(error), { cause: error });
    });
    const value = read(output);
    await writeAnswer(admin, course, file, { call: result.callId, output });
    return { kind: "value", value };
  } catch (error) {
    if (!(error instanceof CallFailed) && !isInvalid(error)) throw error;
    console.error(`The ${task} call gave nothing usable:`, error);
    return { kind: "useless" };
  }
}

/** Zod's error for an answer of the wrong form. */
const isInvalid = (error: unknown) =>
  error instanceof Error && error.name === "ZodError";

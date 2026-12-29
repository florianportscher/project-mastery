import "server-only";
import type { z } from "zod";
import {
  gapsSchema,
  joinSchema,
  mapGapsCallSettings,
  mapJoinCallSettings,
  mapPartCallSettings,
  partSchema,
} from "@/features/tutoring/ai/course-map";
import {
  listedPortion,
  outlineCallSettings,
} from "@/features/tutoring/ai/outline";
import {
  knownIds,
  mapText,
  type CourseMap,
  type DraftTopic,
  type JoinedOrder,
} from "@/features/tutoring/domain/course-map";
import {
  entryText,
  numberedOutline,
  portionsOf,
  type ListedPortion,
  type Outline,
  type Portion,
  type SourceDocument,
} from "@/features/tutoring/domain/outline";
import {
  answerFile,
  deleteAnswers,
  MAP_FILE,
  OUTLINE_FILE,
  readAnswer,
  readCourseFiles,
  writeCourseFile,
} from "@/features/tutoring/server/course-files";
import { recordEvent } from "@/features/tracking/server";
import {
  meteredStream,
  RATE_LIMITED_STEP_RETRIES,
  withOwnSettings,
} from "@/features/usage/server";
import { getAiEnv } from "@/lib/ai/env";
import type { AiTask } from "@/lib/ai/models";
import { paceCall } from "@/lib/ai/pacing";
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
  atOnce: number;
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
  return { documents, portions, atOnce: getAiEnv().AI_CONCURRENCY };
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

/** Topics from the sections of one part (task `map_part`). */
export async function mapPart(
  run: Preparation,
  part: { sections: string[]; letters: string; ofSeveral: boolean },
  shared: string[],
): Promise<Answer<DraftTopic[]>> {
  "use step";
  const admin = createAdminClient();
  const found = await outlineOf(admin, run);
  if (!found) return { kind: "gone" };
  const { course, outline } = found;
  const texts = (ids: string[]) =>
    outline.entries
      .filter((entry) => ids.includes(entry.id))
      .map((entry) => entryText(entry, outline))
      .join("\n\n") || "none";
  const offered = [...part.sections, ...shared];
  const taskIds = offered.filter((id) => id.startsWith("T"));
  const sectionIds = offered.filter((id) => id.startsWith("S"));
  return ask(
    admin,
    course,
    "map_part",
    mapPartCallSettings(sectionIds, taskIds),
    `${factsText(outline)}\n\nTHE SECTIONS OF THIS PART\n\n${texts(part.sections)}\n\nTHE TASKS${part.ofSeveral ? " OF THE WHOLE COURSE. Other parts are mapped by others: give a place only to the tasks and printed solutions that need a topic of this part" : ""}\n\n${texts(shared)}`,
    (output) =>
      partSchema(sectionIds, taskIds)
        .parse(output)
        .topics.map((topic, index) =>
          knownIds({ ...topic, key: `${part.letters}${index + 1}` }, outline),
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
  const found = await outlineOf(admin, run);
  if (!found) return { kind: "gone" };
  await keepAlive(admin, run, "Putting the topics in order");
  const lines = topics.map(
    (topic) =>
      `${topic.key} | ${topic.title} | ${topic.question} | builds on: ${topic.buildsOn || "-"} | exam: ${topic.examPoints}${topic.announced ? ` - ${topic.announced}` : ""}`,
  );
  const keys = topics.map((topic) => topic.key);
  return ask(
    admin,
    found.course,
    "map_join",
    mapJoinCallSettings(keys),
    `${factsText(found.outline)}\n\nTOPICS\n${lines.join("\n")}`,
    (output) => joinSchema(keys).parse(output),
  );
}
joinTopics.maxRetries = RATE_LIMITED_STEP_RETRIES;

/** Places for the entries that no topic took (task `map_gaps`). */
export async function fillGaps(
  run: Preparation,
  map: CourseMap,
  unplaced: string[],
): Promise<Answer<z.infer<ReturnType<typeof gapsSchema>>["places"]>> {
  "use step";
  const admin = createAdminClient();
  const found = await outlineOf(admin, run);
  if (!found) return { kind: "gone" };
  const { course, outline } = found;
  const topicIds = map.topics.map((topic) => topic.id);
  const entries = outline.entries
    .filter((entry) => unplaced.includes(entry.id))
    .map((entry) => entryText(entry, outline));
  return ask(
    admin,
    course,
    "map_gaps",
    mapGapsCallSettings(unplaced, topicIds),
    `THE MAP\n${mapText(map)}\n\nENTRIES WITHOUT A PLACE\n${entries.join("\n\n")}`,
    (output) => gapsSchema(unplaced, topicIds).parse(output).places,
  );
}
fillGaps.maxRetries = RATE_LIMITED_STEP_RETRIES;

export async function finishPreparation(
  run: Preparation,
  map: CourseMap,
): Promise<void> {
  "use step";
  const admin = createAdminClient();
  const course = await keepAlive(admin, run);
  if (!course) return;
  await writeCourseFile(admin, course, MAP_FILE, mapText(map));
  // Before the end: once the Course is ready, this step runs no second time.
  await deleteAnswers(admin, course);
  await endPreparation(admin, run, { status: "ready", failure: null });
  await recordEvent(admin, {
    ...eventOf(course),
    type: "preparation_finished",
    data: { topics: map.topics.length },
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
 * answer is stored until the preparation is ready, so an attempt after a
 * failure makes only the calls that are missing: a large Course takes over
 * 60. A call that sends something else, such as after a new Material or with a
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
      return { kind: "value", value: read(earlier) };
    } catch (error) {
      // Stored by a version of the app that asked for another form.
      if (!isInvalid(error)) throw error;
    }
  }
  await paceCall();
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
    await writeCourseFile(admin, course, file, JSON.stringify(output));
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

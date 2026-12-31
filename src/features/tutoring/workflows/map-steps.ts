import "server-only";
import {
  deleteMaterialsOf,
  usedMaterials,
  versionsBefore,
} from "@/features/courses/server";
import { CHAPTERS } from "@/features/tutoring/domain/chapter";
import {
  checkedMap,
  partsToCheck,
} from "@/features/tutoring/domain/checked-map";
import {
  closedParts,
  MAP_FILE,
  uncovered,
  type CourseMap,
  type Move,
  type Question,
  type SourceDocument,
} from "@/features/tutoring/domain/course-map";
import {
  passagesIn,
  portionsOf,
  type FilePart,
} from "@/features/tutoring/domain/file-parts";
import { inFixedOrder } from "@/features/tutoring/domain/joined-course";
import {
  knownParts,
  lastNumbers,
  withWork,
} from "@/features/tutoring/domain/known-course";
import {
  newVersion,
  pagesNow,
  withTopicIds,
} from "@/features/tutoring/domain/new-version";
import {
  exercisesOf,
  type Exercise,
} from "@/features/tutoring/domain/exercise-groups";
import { withTwins } from "@/features/tutoring/domain/relevance";
import {
  deleteAnswers,
  deleteCourseAnswers,
  deletePlan,
  PLAN_FILE,
  planOf,
  readCourseFiles,
  rewriteCourseFiles,
} from "@/features/tutoring/server/course-files";
import {
  moveTasks,
  withLaterMoves,
} from "@/features/tutoring/server/moved-pages";
import {
  eventOf,
  type Course,
} from "@/features/tutoring/workflows/ask-preparation";
import {
  loadBegun,
  loadDocument,
  loadMaterials,
  openCourse,
  type Preparation,
} from "@/features/tutoring/workflows/preparation-loading";
import type { PartToRead } from "@/features/tutoring/workflows/prepare-steps";
import { recordEvent } from "@/features/tracking/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { failed } from "@/lib/supabase/failed";
import type { AdminSupabase } from "@/lib/supabase/types";

/**
 * The steps of a preparation that read and write the stored map: what is
 * known from before, and how that goes on. They make no AI call.
 */

/** A Material that no preparation has looked at. */
type NewDocument = {
  document: SourceDocument;
  /** The Material in the map of which it is a new version. */
  replaces: string | null;
};

/**
 * The Materials to prepare from, the ones that are new, and what is known
 * about the others; null when it was superseded.
 */
export async function startPreparation(run: Preparation): Promise<{
  documents: SourceDocument[];
  fresh: NewDocument[];
  known: FilePart[];
} | null> {
  "use step";
  const admin = createAdminClient();
  const course = await openCourse(admin, run, "Looking through your materials");
  if (!course) return null;
  const [materials, { map }] = await Promise.all([
    loadMaterials(admin, course),
    readCourseFiles(admin, course.id),
  ]);
  const inMap = (materialId: string) =>
    map?.documents.find((document) => document.materialId === materialId);
  let { documents: number } = lastNumbers(map);
  const predecessorOf = (materialId: string) =>
    versionsBefore(materials, materialId).find(inMap) ?? null;
  // Chapters name pages by the document, so its name stays and is its own.
  const names = new Set(map?.documents.map(({ name }) => name));
  const newName = (name: string) => {
    let free = name;
    for (let count = 2; names.has(free); count++) free = `${name} (${count})`;
    names.add(free);
    return free;
  };
  const documents = inFixedOrder(usedMaterials(materials)).map(
    ({ id, name }) => ({
      id: inMap(id)?.id ?? `D${++number}`,
      materialId: id,
      name:
        inMap(id)?.name ??
        inMap(predecessorOf(id) ?? "")?.name ??
        newName(name),
    }),
  );
  const fresh = documents
    .filter(({ materialId }) => !inMap(materialId))
    .map((document) => ({
      document,
      replaces: predecessorOf(document.materialId),
    }));
  await recordEvent(admin, {
    ...eventOf(course),
    type: "preparation_started",
    data: {
      materials: documents.map(({ name }) => name),
      ...(map && { added: fresh.map(({ document }) => document.name) }),
    },
  });
  return {
    documents,
    fresh,
    known: map
      ? knownParts(map).filter(({ place }) =>
          documents.some(({ id }) => id === place.document),
        )
      : [],
  };
}

/** The parts of a new version, as the ones the Student knows. */
export async function continueParts(
  run: Preparation,
  { document, replaces }: NewDocument,
  parts: FilePart[],
): Promise<FilePart[] | null> {
  "use step";
  const admin = createAdminClient();
  const course = await openCourse(admin, run);
  if (!course) return null;
  const { map } = await readCourseFiles(admin, course.id);
  const old = map?.documents.find(({ materialId }) => materialId === replaces);
  if (!map || !old) return parts;
  const [before, passages, begun] = await Promise.all([
    loadDocument(admin, course, old),
    loadDocument(admin, course, document),
    loadBegun(admin, course),
  ]);
  return newVersion(
    {
      parts: knownParts(map).filter(({ place }) => place.document === old.id),
      passages: before,
    },
    { parts, passages },
    { begun, now: new Date().toISOString() },
  );
}

/** What the Student wants changed in the topics of one part. */
export type Change = { part: string; wish: string };

/** The part whose topics are to change; null when it isn't there any more. */
export async function openPart(
  run: Preparation,
  change: Change,
): Promise<{
  document: SourceDocument;
  known: FilePart;
  toRead: PartToRead;
} | null> {
  "use step";
  const admin = createAdminClient();
  const course = await openCourse(admin, run, "Changing the topics");
  if (!course) return null;
  const { map } = await readCourseFiles(admin, course.id);
  const known = map && knownParts(map).find(({ id }) => id === change.part);
  const document = map?.documents.find(
    ({ id }) => id === known?.place.document,
  );
  if (!known || !document) return null;
  const passages = await loadDocument(admin, course, document);
  await recordEvent(admin, {
    ...eventOf(course),
    type: "preparation_started",
    data: { materials: [document.name], added: [], wish: change.wish },
  });
  return {
    document,
    known,
    toRead: {
      ...known,
      call: "",
      hasTasks: false,
      portions: portionsOf(passagesIn(passages, known.place)).map(
        (portion) => ({
          from: portion[0]!.number,
          to: portion.at(-1)!.number,
        }),
      ),
    },
  };
}

/** The map before a change, and the ids that its new topics go on with. */
export async function continueTopics(
  run: Preparation,
  known: FilePart,
  topics: FilePart["topics"],
): Promise<{ before: CourseMap; topics: FilePart["topics"] } | null> {
  "use step";
  const admin = createAdminClient();
  const course = await openCourse(admin, run);
  if (!course) return null;
  const [{ map }, begun] = await Promise.all([
    readCourseFiles(admin, course.id),
    loadBegun(admin, course),
  ]);
  return (
    map && { before: map, topics: withTopicIds(known.topics, topics, begun) }
  );
}

/**
 * The exercises to sort, the questions of old exams that they are measured
 * by, and whether that is another measure than the last one. An exam that the
 * Student keeps for the end or called not relevant is none, also when it came
 * back in another file. A sheet that prints a kept one is left out: its
 * exercises are sorted with the first update after it is open.
 */
export async function exercisesToSort(
  run: Preparation,
  found: CourseMap,
): Promise<{
  exercises: Exercise[];
  exams: Question[];
  gradeAgain: boolean;
} | null> {
  "use step";
  const admin = createAdminClient();
  const course = await openCourse(admin, run);
  if (!course) return null;
  const { map: before, plan } = await readCourseFiles(admin, course.id);
  // Without a map from before, a plan names other parts.
  const { keptParts: kept = [], notRelevant = [] } = (before && plan) ?? {};
  let map = found;
  if (before && kept.length + notRelevant.length > 0) {
    const checked = checkedMap(
      found,
      await loadToCheck(admin, course, found),
      before,
    );
    map = withWork(checked, before, { begun: new Set(), kept });
  }
  const closed = closedParts(map, kept);
  const aside = [...closed, ...withTwins(map, [...kept, ...notRelevant])];
  const exams = map.parts.filter(
    (part) => part.kind === "exam" && !part.gone && !aside.includes(part),
  );
  return {
    // By its place, because a part that came back has another id here.
    exercises: exercisesOf(found).filter(
      ({ part }) =>
        !closed.some(
          ({ place }) =>
            place.document === part.place.document &&
            place.from === part.place.from,
        ),
    ),
    exams: map.questions.filter(({ part }) =>
      exams.some(({ id }) => id === part),
    ),
    gradeAgain:
      before !== null &&
      (before.gradeAgain === true ||
        exams.some(({ id }) => !before.parts.some((part) => part.id === id))),
  };
}

/** The passages that `checkedMap` compares. */
async function loadToCheck(
  admin: AdminSupabase,
  course: Course,
  found: CourseMap,
) {
  const wanted = partsToCheck(found).map(({ place }) => place.document);
  const passages = await Promise.all(
    found.documents
      .filter(({ id }) => wanted.includes(id))
      .map((document) => loadDocument(admin, course, document)),
  );
  return passages.flat();
}

/** Stores the map with all that must not get lost, and ends the work. */
export async function finishPreparation(
  run: Preparation,
  found: CourseMap,
): Promise<void> {
  "use step";
  const admin = createAdminClient();
  const course = await openCourse(admin, run);
  if (!course) return;
  const [passages, { map: before }, materials] = await Promise.all([
    loadToCheck(admin, course, found),
    readCourseFiles(admin, course.id),
    loadMaterials(admin, course),
  ]);
  // Without a map from before, a plan would name topics by other numbers.
  if (!before) await deletePlan(admin, course);
  // A step that runs twice finds the new Materials in the map, and no page
  // moves a second time.
  const known = before?.moves ?? [];
  const moves = [
    ...known,
    ...(before ? await newMoves(admin, course, before, found, materials) : []),
  ];
  const checked = {
    ...checkedMap(found, passages, before),
    moves,
  };
  let map: CourseMap = checked;
  await rewriteCourseFiles(
    admin,
    course,
    { names: [PLAN_FILE], folder: CHAPTERS },
    async ({ [PLAN_FILE]: plan, ...chapters }) => {
      const begun = await loadBegun(admin, course);
      const kept = planOf(plan)?.keptParts ?? [];
      map = before ? withWork(checked, before, { begun, kept }) : checked;
      return {
        ...Object.fromEntries(
          Object.entries(chapters).map(([name, text]) => [
            name,
            withLaterMoves(text!, map, known.length),
          ]),
        ),
        [MAP_FILE]: JSON.stringify(map, null, 1),
      };
    },
  );
  await moveTasks(admin, course, map.moves);
  // Only what the stored map has left behind: a version that was read since
  // this run began still needs the one before it, for the next update.
  await deleteMaterialsOf(
    admin,
    course.owner,
    map.documents.flatMap(({ materialId }) =>
      versionsBefore(materials, materialId),
    ),
  );
  // Before the end: once the Course is ready, this step runs no second time.
  // The answers about each Material stay, for a preparation with new ones.
  await deleteCourseAnswers(admin, course);
  await endPreparation(admin, run, {
    status: "ready",
    failure: null,
    material_ids: map.documents.map(({ materialId }) => materialId),
  });
  await recordEvent(admin, {
    ...eventOf(course),
    type: "preparation_finished",
    data: {
      topics: map.topics.length,
      announced: map.announced.map(({ title }) => title),
      questions: map.questions.length,
      uncovered: map.questions.filter(uncovered).map(({ label }) => label),
    },
  });
}

/** Where the pages stand now of each Material that this run replaces. */
async function newMoves(
  admin: AdminSupabase,
  course: Course,
  before: CourseMap,
  { documents }: CourseMap,
  materials: Awaited<ReturnType<typeof loadMaterials>>,
): Promise<Move[]> {
  const replaced = documents.flatMap((document) => {
    const isIn = (id: string) =>
      before.documents.find(({ materialId }) => materialId === id);
    if (isIn(document.materialId)) return [];
    const old = versionsBefore(materials, document.materialId)
      .map(isIn)
      .find(Boolean);
    return old ? [{ old, document }] : [];
  });
  return Promise.all(
    replaced.map(async ({ old, document }) => {
      const [was, is] = await Promise.all([
        loadDocument(admin, course, old),
        loadDocument(admin, course, document),
      ]);
      return {
        name: document.name,
        from: old.materialId,
        to: document.materialId,
        pages: pagesNow(was, is),
      };
    }),
  );
}

/**
 * Ends the preparation with a reason for the Student. With `startOver`, the
 * answers so far led to it, so the next attempt asks for all of them again.
 * After a change that failed the topics are still as good as before.
 */
export async function failPreparation(
  run: Preparation,
  reason: string,
  { startOver = false, isChange = false },
): Promise<void> {
  "use step";
  const admin = createAdminClient();
  const course = await openCourse(admin, run);
  if (!course) return;
  if (startOver) await deleteAnswers(admin, course);
  await endPreparation(admin, run, {
    status: isChange ? "ready" : "failed",
    failure: reason,
  });
  await recordEvent(admin, {
    ...eventOf(course),
    type: "preparation_failed",
    data: { reason },
  });
}

async function endPreparation(
  admin: AdminSupabase,
  { courseId, attempt }: Preparation,
  end: {
    status: "ready" | "failed";
    failure: string | null;
    material_ids?: string[];
  },
): Promise<void> {
  const { error } = await admin
    .from("preparations")
    .update({ ...end, progress: null })
    .eq("course_id", courseId)
    .eq("attempt", attempt!);
  if (error) failed("Ending the preparation", error);
}

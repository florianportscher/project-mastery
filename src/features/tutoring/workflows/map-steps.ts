import "server-only";
import {
  deleteMaterialsOf,
  usedMaterials,
  versionsBefore,
} from "@/features/courses/server";
import {
  checkedMap,
  partsToCheck,
} from "@/features/tutoring/domain/checked-map";
import {
  MAP_FILE,
  uncovered,
  type CourseMap,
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
  deleteAnswers,
  deleteCourseAnswers,
  deletePlan,
  readCourseFiles,
  writeCourseFiles,
} from "@/features/tutoring/server/course-files";
import { movePages } from "@/features/tutoring/server/moved-pages";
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
  const documents = inFixedOrder(usedMaterials(materials)).map(
    ({ id, name }) => ({
      id: inMap(id)?.id ?? `D${++number}`,
      materialId: id,
      name,
    }),
  );
  const fresh = documents
    .filter(({ materialId }) => !inMap(materialId))
    .map((document) => ({
      document,
      replaces:
        versionsBefore(materials, document.materialId).find(inMap) ?? null,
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

/** Stores the map with all that must not get lost, and ends the work. */
export async function finishPreparation(
  run: Preparation,
  found: CourseMap,
): Promise<void> {
  "use step";
  const admin = createAdminClient();
  const course = await openCourse(admin, run);
  if (!course) return;
  const wanted = partsToCheck(found).map(({ place }) => place.document);
  const [passages, { map: before, plan }, materials, begun] = await Promise.all(
    [
      Promise.all(
        found.documents
          .filter(({ id }) => wanted.includes(id))
          .map((document) => loadDocument(admin, course, document)),
      ),
      readCourseFiles(admin, course.id),
      loadMaterials(admin, course),
      loadBegun(admin, course),
    ],
  );
  const checked = checkedMap(found, passages.flat());
  const map = before
    ? withWork(checked, before, { begun, kept: plan?.keptParts ?? [] })
    : checked;
  // Without a map from before, a plan would name topics by other numbers.
  if (!before) await deletePlan(admin, course);
  const moved = before
    ? await movedPages(admin, course, { before, map, materials })
    : {};
  // One statement: a step that runs twice finds the new Materials in the map
  // and moves no page a second time.
  await writeCourseFiles(admin, course, {
    ...moved,
    [MAP_FILE]: JSON.stringify(map, null, 1),
  });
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

/** The chapters, as far as they name pages of a Material that was replaced. */
async function movedPages(
  admin: AdminSupabase,
  course: Course,
  {
    before,
    map,
    materials,
  }: {
    before: CourseMap;
    map: CourseMap;
    materials: Awaited<ReturnType<typeof loadMaterials>>;
  },
): Promise<Record<string, string>> {
  const replaced = map.documents.flatMap((document) => {
    const isIn = (id: string) =>
      before.documents.find(({ materialId }) => materialId === id);
    if (isIn(document.materialId)) return [];
    const old = versionsBefore(materials, document.materialId)
      .map(isIn)
      .find(Boolean);
    return old ? [{ old, document }] : [];
  });
  return movePages(
    admin,
    course,
    await Promise.all(
      replaced.map(async ({ old, document }) => {
        const [was, is] = await Promise.all([
          loadDocument(admin, course, old),
          loadDocument(admin, course, document),
        ]);
        return { old, document, pages: pagesNow(was, is) };
      }),
    ),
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

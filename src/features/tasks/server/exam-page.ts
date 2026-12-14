import "server-only";
import { z } from "zod";
import { loadBrief } from "@/features/brief/server";
import { mockExamPath } from "@/features/tasks/domain/exam-paths";
import { mockExamRunPath } from "@/features/tasks/domain/exam-paths";
import {
  listMockExams,
  loadExamRun,
} from "@/features/tasks/server/exam-queries";
import { resolvePictures } from "@/features/tasks/server/queries";
import { aidNames, aidsText } from "@/lib/exam-aids";
import { requireUser } from "@/lib/auth/user";
import { MATERIALS_BUCKET } from "@/lib/supabase/buckets";
import { failed } from "@/lib/supabase/failed";
import { createClient } from "@/lib/supabase/server";

type Run = NonNullable<Awaited<ReturnType<typeof loadExamRun>>>;

/** What a run's page shows: the run with its tasks' photos and pictures. */
export type MockExamRunPage = Omit<Run, "tasks"> & {
  owner: string;
  /** "Calculator, Formula sheet" or "none allowed", as the Brief words it. */
  aids: string;
  /** The server's time, to set the browser's clock against. */
  now: string;
  tasks: Array<
    Omit<Run["tasks"][number], "photos" | "pictures"> & {
      photos: Array<{ path: string; url: string }>;
      pictures: Awaited<ReturnType<typeof resolvePictures>>;
    }
  >;
};

/** The old exams to choose from, with the run that isn't handed in. */
export async function getMockExamList(courseId: string) {
  await requireUser(mockExamPath(courseId));
  if (!z.uuid().safeParse(courseId).success) return null;
  return listMockExams(await createClient(), courseId);
}

/** A run of the signed-in Student; null when it is unknown or of another Course. */
export async function getMockExamRunPage(
  courseId: string,
  runId: string,
): Promise<MockExamRunPage | null> {
  const user = await requireUser(mockExamRunPath(courseId, runId));
  if (
    !z.uuid().safeParse(courseId).success ||
    !z.uuid().safeParse(runId).success
  )
    return null;
  const supabase = await createClient();
  const run = await loadExamRun(supabase, runId);
  if (!run || run.courseId !== courseId) return null;
  const paths = run.tasks.flatMap((task) => task.photos);
  const [brief, signed, pictures] = await Promise.all([
    loadBrief(supabase, courseId),
    paths.length > 0
      ? supabase.storage.from(MATERIALS_BUCKET).createSignedUrls(paths, 3600)
      : null,
    Promise.all(
      run.tasks.map((task) => resolvePictures(supabase, task.pictures)),
    ),
  ]);
  if (signed?.error) failed("Loading the photos", signed.error);
  const urls = new Map(
    (signed?.data ?? []).flatMap((entry) =>
      entry.signedUrl && entry.path ? [[entry.path, entry.signedUrl]] : [],
    ),
  );
  return {
    ...run,
    owner: user.id,
    aids: brief ? aidsText(aidNames(brief.fields)) : aidsText([]),
    now: new Date().toISOString(),
    tasks: run.tasks.map((task, i) => ({
      ...task,
      pictures: pictures[i] ?? [],
      photos: task.photos.flatMap((path) => {
        const url = urls.get(path);
        return url ? [{ path, url }] : [];
      }),
    })),
  };
}

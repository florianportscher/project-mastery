import "server-only";
import { nextStep, type Step } from "@/features/session/domain/next-step";
import { preparePending } from "@/features/session/server/prepare";
import {
  loadOpenSessionRow,
  loadSessionFacts,
  type SessionRow,
} from "@/features/session/server/session-facts";
import { MATERIALS_BUCKET } from "@/lib/supabase/buckets";
import { UNIQUE_VIOLATION } from "@/lib/supabase/error-codes";
import { failed } from "@/lib/supabase/failed";
import type { Supabase } from "@/lib/supabase/types";
import { addDays } from "@/lib/time-zone";

/** Where the Student goes on in a session. */
export type SessionStep = { sessionId: string; step: Step };

/**
 * The next step of the Course's open session on the Student's local day
 * `today`; null when none is open. It starts preparing what the next steps
 * lack, and at the end finishes the session: see `finishSession`.
 * `readChapter`: the Student pressed on from the chapter to its tasks,
 * which the session stores.
 */
export async function goOn(
  supabase: Supabase,
  courseId: string,
  today: string,
  { readChapter = false, retry = false } = {},
): Promise<SessionStep | null> {
  const open = await loadOpenSessionRow(supabase, courseId);
  if (!open) return null;
  const session =
    readChapter && open.chapter_id && !open.chapter_read_at
      ? await markChapterRead(supabase, open)
      : open;
  const facts = await loadSessionFacts(supabase, session, today);
  const next = nextStep(facts);
  if (next.step.kind === "end") {
    await finishSession(supabase, session, today);
  } else {
    await preparePending(supabase, courseId, today, next, retry);
  }
  return { sessionId: session.id, step: next.step };
}

/** Stores that the Student pressed on from the session's chapter to its tasks. */
async function markChapterRead(
  supabase: Supabase,
  session: SessionRow,
): Promise<SessionRow> {
  const chapterReadAt = new Date().toISOString();
  const { error } = await supabase
    .from("sessions")
    .update({ chapter_read_at: chapterReadAt })
    .eq("id", session.id)
    .is("chapter_read_at", null);
  if (error) failed("Storing that the chapter was read", error);
  return { ...session, chapter_read_at: chapterReadAt };
}

/**
 * Finishes a session: sets `finished_at`, deletes the photos of its answers
 * (what was read from them stays), opens the next session and starts
 * preparing its quick questions and first tasks for the next day.
 */
async function finishSession(
  supabase: Supabase,
  session: SessionRow,
  today: string,
): Promise<void> {
  // Another request finished it first.
  if (!(await closeSession(supabase, session.id))) return;
  const opened = await supabase
    .from("sessions")
    .insert({ course_id: session.course_id, started_on: today });
  // Another request opened the next one first.
  if (opened.error && opened.error.code !== UNIQUE_VIOLATION)
    failed("Opening the next session", opened.error);
  const next = await loadOpenSessionRow(supabase, session.course_id);
  if (!next) return;
  const tomorrow = addDays(today, 1);
  const facts = await loadSessionFacts(supabase, next, tomorrow);
  // A new session starts fresh, even after a failed preparation.
  await preparePending(
    supabase,
    session.course_id,
    tomorrow,
    nextStep(facts),
    true,
  );
}

/**
 * Sets a session's `finished_at` and deletes the photos of its answers;
 * what was read from them stays. False when it was already finished.
 */
export async function closeSession(
  supabase: Supabase,
  sessionId: string,
): Promise<boolean> {
  const finished = await supabase
    .from("sessions")
    .update({ finished_at: new Date().toISOString() })
    .eq("id", sessionId)
    .is("finished_at", null)
    .select("id");
  if (finished.error) failed("Finishing the session", finished.error);
  if (finished.data.length === 0) return false;
  await deletePhotos(supabase, sessionId);
  return true;
}

async function deletePhotos(supabase: Supabase, sessionId: string) {
  const answers = await supabase
    .from("answers")
    .select("id, photos, tasks!inner(session_id)")
    .eq("tasks.session_id", sessionId)
    .not("photos", "is", null);
  if (answers.error) failed("Loading the session's photos", answers.error);
  const withPhotos = answers.data.filter(
    (answer) => Array.isArray(answer.photos) && answer.photos.length > 0,
  );
  const paths = withPhotos.flatMap((answer) =>
    (answer.photos as unknown[]).filter((p) => typeof p === "string"),
  );
  if (paths.length === 0) return;
  const removed = await supabase.storage.from(MATERIALS_BUCKET).remove(paths);
  if (removed.error) {
    console.error("Deleting the session's photos failed:", removed.error);
    return;
  }
  const cleared = await supabase
    .from("answers")
    .update({ photos: [] })
    .in(
      "id",
      withPhotos.map((answer) => answer.id),
    );
  if (cleared.error) failed("Clearing the photos", cleared.error);
}

import "server-only";
import { start } from "workflow/api";
import { startChapter } from "@/features/chapters/server";
import { nextStep, type Need } from "@/features/session/domain/next-step";
import {
  loadOpenSessionRow,
  loadSessionFacts,
} from "@/features/session/server/session-facts";
import { prepareTasks, writeQuickQuestions } from "@/features/tasks/server";
import { RATE_LIMITED_STEP_RETRIES } from "@/features/usage/server";
import { paceCall } from "@/lib/ai/pacing";
import { createAdminClient } from "@/lib/supabase/admin";
import { failed } from "@/lib/supabase/failed";

export type PreparationRequest = {
  courseId: string;
  /** The Student's local day the next steps are for, YYYY-MM-DD. */
  today: string;
};

/**
 * The first thing the open session's next steps need, stored as the need
 * being written; null when nothing. `waited`: the step waits for it.
 */
export async function findNeed(
  request: PreparationRequest,
): Promise<{ sessionId: string; need: Need; waited: boolean } | null> {
  "use step";
  const supabase = createAdminClient();
  const session = await loadOpenSessionRow(supabase, request.courseId);
  if (!session) return null;
  const facts = await loadSessionFacts(supabase, session, request.today);
  // The preparation that runs is this one: what it lacks is its work.
  const { step, needs } = nextStep({
    ...facts,
    preparation: { status: "preparing", need: null },
  });
  const need = needs[0];
  if (!need) return null;
  const { error } = await supabase
    .from("session_preparations")
    .update({ need, stage: "writing" })
    .eq("course_id", request.courseId)
    .eq("status", "preparing");
  if (error) failed("Storing the need being prepared", error);
  return { sessionId: session.id, need, waited: step.kind === "preparing" };
}

async function loadOwner(sessionId: string) {
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("sessions")
    .select("owner, course_id")
    .eq("id", sessionId)
    .single();
  if (error) failed("Loading the session", error);
  return { supabase, owner: data.owner, courseId: data.course_id };
}

/** Writes the session's quick questions; false when that failed. */
export async function writeQuick(
  sessionId: string,
  need: Extract<Need, { kind: "quick" }>,
): Promise<boolean> {
  "use step";
  const { supabase, owner, courseId } = await loadOwner(sessionId);
  // The Student waits for them, so no call is left free for them.
  await paceCall();
  const outcome = await writeQuickQuestions(supabase, {
    studentId: owner,
    courseId,
    sessionId,
    next: need.next,
    basics: need.basics,
  });
  return outcome === "written";
}
writeQuick.maxRetries = RATE_LIMITED_STEP_RETRIES;

/** Stores the session's chapter and starts writing it. */
export async function startSessionChapter(
  sessionId: string,
  need: Extract<Need, { kind: "chapter" }>,
): Promise<boolean> {
  "use step";
  const { supabase, owner, courseId } = await loadOwner(sessionId);
  await startChapter(
    supabase,
    courseId,
    need.kcIds,
    async (chapterId) => {
      const { error } = await supabase
        .from("sessions")
        .update({ chapter_id: chapterId })
        .eq("id", sessionId)
        .is("chapter_id", null);
      if (error) failed("Linking the chapter", error);
    },
    owner,
  );
  return true;
}
startSessionChapter.maxRetries = 0;

/** Starts preparing tasks, or an own task's steps, as their own run. */
export async function startTasks(
  sessionId: string,
  need: Extract<Need, { kind: "tasks" | "own" }>,
) {
  "use step";
  return start(prepareTasks, [
    need.kind === "own"
      ? { sessionId, groups: [], ownTaskId: need.taskId }
      : {
          sessionId,
          groups: need.groups,
          earlier: need.earlier,
          short: need.short,
        },
  ]);
}

/**
 * Ends the Course's preparation as done, or as failed on `need` (null when
 * unknown), which keeps the stage it failed in.
 */
export async function endPreparation(
  courseId: string,
  status: "done" | "failed",
  need: Need | null = null,
): Promise<void> {
  "use step";
  const { error } = await createAdminClient()
    .from("session_preparations")
    .update({
      status,
      finished_at: new Date().toISOString(),
      need,
      ...(status === "done" && { stage: null }),
    })
    .eq("course_id", courseId)
    .eq("status", "preparing");
  if (error) failed("Ending the preparation", error);
}

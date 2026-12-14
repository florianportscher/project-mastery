import "server-only";
import { failed } from "@/lib/supabase/failed";
import { createClient } from "@/lib/supabase/server";

/** The map build a flag is for: what a later rebuild changes. */
export type FlagBuild = {
  appCommit: string | null;
  startedAt: string;
  finishedAt?: string | null;
};

/** Whether the developer flagged this very build of the Course's map. */
export async function isBuildFlagged(
  courseId: string,
  build: FlagBuild,
): Promise<boolean> {
  const supabase = await createClient();
  let query = supabase
    .from("developer_flags")
    .select("started_at, finished_at")
    .eq("course_id", courseId)
    .is("chat_id", null);
  query =
    build.appCommit === null
      ? query.is("app_commit", null)
      : query.eq("app_commit", build.appCommit);
  const { data, error } = await query;
  if (error) failed("Reading the build's flags", error);
  const same = (a: string | null, b: string | null) =>
    a !== null && b !== null && Date.parse(a) === Date.parse(b);
  // Flags sent before #512 have no `started_at` and keep `finished_at`.
  return data.some((flag) =>
    flag.started_at === null
      ? same(flag.finished_at, build.finishedAt ?? null)
      : same(flag.started_at, build.startedAt),
  );
}

/**
 * Stores a flag for the Course's current map build the page showed
 * (`buildStartedAt`). "not-found" when the Course is not the developer's own
 * or has no build, and "build-changed" when the Course's build started at another time since.
 */
export async function addFlag(input: {
  owner: string;
  courseId: string;
  /** Flags this session of the Course instead of its map build. */
  sessionId?: string;
  buildStartedAt?: string;
  note: string;
}): Promise<"stored" | "not-found" | "build-changed"> {
  const supabase = await createClient();
  const { owner, courseId, sessionId, buildStartedAt, note } = input;
  if (sessionId) {
    const session = await supabase
      .from("sessions")
      .select("id")
      .eq("id", sessionId)
      .eq("course_id", courseId)
      .maybeSingle();
    if (session.error) failed("Reading the session", session.error);
    if (!session.data) return "not-found";
    const flagged = await supabase.from("developer_flags").insert({
      owner,
      course_id: courseId,
      session_id: sessionId,
      note,
    });
    if (flagged.error) failed("Storing the flag", flagged.error);
    return "stored";
  }
  const { data, error: readError } = await supabase
    .from("knowledge_map_builds")
    .select("app_commit, started_at")
    .eq("course_id", courseId)
    .maybeSingle();
  if (readError) failed("Reading the build", readError);
  if (!data) return "not-found";
  if (
    !buildStartedAt ||
    Date.parse(buildStartedAt) !== Date.parse(data.started_at)
  ) {
    return "build-changed";
  }
  const { error } = await supabase
    .from("developer_flags")
    .insert({ owner, course_id: courseId, note, ...data });
  if (error) failed("Storing the flag", error);
  return "stored";
}

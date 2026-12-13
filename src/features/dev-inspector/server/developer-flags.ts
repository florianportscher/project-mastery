import "server-only";
import { failed } from "@/lib/supabase/failed";
import { createClient } from "@/lib/supabase/server";

/** The map build a flag is for: what a later rebuild changes. */
export type FlagBuild = {
  appCommit: string | null;
  startedAt: string;
  finishedAt?: string | null;
};

/**
 * Whether the developer flagged this Chat. Callers check access with
 * `isDeveloper` first.
 */
export async function isChatFlagged(chatId: string): Promise<boolean> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("developer_flags")
    .select("id")
    .eq("chat_id", chatId)
    .limit(1);
  if (error) failed("Reading the Chat's flags", error);
  return data.length > 0;
}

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
 * Stores a flag for a Chat, or without `chatId` for the Course's current map
 * build the page showed (`buildStartedAt`). "not-found" when the Chat or
 * Course is not the developer's own or the Course has no build, and
 * "build-changed" when the Course's build started at another time since.
 */
export async function addFlag(input: {
  owner: string;
  courseId: string;
  chatId?: string;
  buildStartedAt?: string;
  note: string;
}): Promise<"stored" | "not-found" | "build-changed"> {
  const supabase = await createClient();
  const { owner, courseId, chatId, buildStartedAt, note } = input;
  let target:
    { chat_id: string } | { app_commit: string | null; started_at: string };
  if (chatId) {
    const { data, error } = await supabase
      .from("chats")
      .select("id")
      .eq("id", chatId)
      .eq("course_id", courseId)
      .maybeSingle();
    if (error) failed("Reading the Chat", error);
    if (!data) return "not-found";
    target = { chat_id: chatId };
  } else {
    const { data, error } = await supabase
      .from("knowledge_map_builds")
      .select("app_commit, started_at")
      .eq("course_id", courseId)
      .maybeSingle();
    if (error) failed("Reading the build", error);
    if (!data) return "not-found";
    if (
      !buildStartedAt ||
      Date.parse(buildStartedAt) !== Date.parse(data.started_at)
    ) {
      return "build-changed";
    }
    target = data;
  }
  const { error } = await supabase
    .from("developer_flags")
    .insert({ owner, course_id: courseId, note, ...target });
  if (error) failed("Storing the flag", error);
  return "stored";
}

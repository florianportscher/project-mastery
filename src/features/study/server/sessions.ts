import "server-only";
import { sessionEnd } from "@/features/study/domain/session-end";
import { failed } from "@/lib/supabase/failed";
import type { Supabase } from "@/lib/supabase/types";

/**
 * When a Chat's Study session ends: End session writes `ended_at`, and a
 * session idle for 2 hours counts as ended at its newest message
 * (`sessionEnd`), which reads compute without writing.
 */

type ChatSession = {
  id: string;
  courseId: string;
  endedAt: string | null;
  newestMessageAt: string | null;
  /** 1 to 5; null until rated. */
  rating: number | null;
  ratingNote: string | null;
};

/** The Chat's Study session with its Chat's newest message; null without one. */
export async function loadChatSession(
  supabase: Supabase,
  chatId: string,
): Promise<ChatSession | null> {
  const [session, chat] = await Promise.all([
    supabase
      .from("study_sessions")
      .select("id, course_id, ended_at, rating, rating_note")
      .eq("chat_id", chatId)
      .maybeSingle(),
    supabase
      .from("chats")
      .select("last_message_at")
      .eq("id", chatId)
      .maybeSingle(),
  ]);
  if (session.error) failed("Loading the Study session", session.error);
  if (chat.error) failed("Loading the Chat", chat.error);
  if (!session.data) return null;
  return {
    id: session.data.id,
    courseId: session.data.course_id,
    endedAt: session.data.ended_at,
    newestMessageAt: chat.data?.last_message_at ?? null,
    rating: session.data.rating,
    ratingNote: session.data.rating_note,
  };
}

export type TutorSession = {
  id: string;
  startedAt: string;
  /** The graded Mock exam it goes through; null for none. */
  mockId: string | null;
  /** The length the Student chose; null for Open. */
  plannedMinutes: number | null;
};

/** The Chat's Study session as a reply tutors in it; null without one. */
export async function loadTutorSession(
  supabase: Supabase,
  chatId: string,
): Promise<TutorSession | null> {
  const { data, error } = await supabase
    .from("study_sessions")
    .select("id, started_at, mock_id, planned_minutes")
    .eq("chat_id", chatId)
    .maybeSingle();
  if (error) failed("Loading the Study session", error);
  return (
    data && {
      id: data.id,
      startedAt: data.started_at,
      mockId: data.mock_id,
      plannedMinutes: data.planned_minutes,
    }
  );
}

/**
 * When the Chat's Study session ended at `now`, as an ISO timestamp; null
 * while it runs, or when the Chat has none.
 */
export async function getSessionEnd(
  supabase: Supabase,
  chatId: string,
  now: Date = new Date(),
): Promise<string | null> {
  const session = await loadChatSession(supabase, chatId);
  return session && sessionEnd(session, now);
}

/**
 * Whether the Chat's Study session has ended at `now`, for a message that
 * arrives in it. An idle session's end is written then, at its newest
 * message, so a later message cannot reopen it.
 */
export async function closeIdleSession(
  supabase: Supabase,
  chatId: string,
  now: Date = new Date(),
): Promise<boolean> {
  const session = await loadChatSession(supabase, chatId);
  if (!session) return false;
  const end = sessionEnd(session, now);
  if (end === null) return false;
  if (session.endedAt === null) await endSession(supabase, chatId, end);
  return true;
}

/**
 * Ends the Course's other running Study sessions that are idle at `now`,
 * each at its newest message (#187), for the first reply of the session in
 * `chatId`. It never throws, so it cannot fail the reply: errors are logged.
 */
export async function endIdleSessions(
  supabase: Supabase,
  courseId: string,
  chatId: string,
  now: Date = new Date(),
): Promise<void> {
  try {
    const { data, error } = await supabase
      .from("study_sessions")
      .select("chat_id")
      .eq("course_id", courseId)
      .is("ended_at", null);
    if (error) failed("Loading the running Study sessions", error);
    const chatIds = data.flatMap(({ chat_id }) =>
      chat_id !== null && chat_id !== chatId ? [chat_id] : [],
    );
    if (chatIds.length === 0) return;
    const chats = await supabase
      .from("chats")
      .select("id, last_message_at")
      .in("id", chatIds);
    if (chats.error) failed("Loading the sessions' Chats", chats.error);
    for (const chat of chats.data) {
      const end = sessionEnd(
        { endedAt: null, newestMessageAt: chat.last_message_at },
        now,
      );
      if (end !== null) await endSession(supabase, chat.id, end);
    }
  } catch (error) {
    console.error("Ending the idle Study sessions failed:", error);
  }
}

/**
 * Has the Chat's new Study session go through the Student's graded Mock
 * exam `mockId` of the same Course (`set_session_mock`). False, changing
 * nothing, for any other mock or once the session has a Question.
 */
export async function setSessionMock(
  supabase: Supabase,
  chatId: string,
  mockId: string,
): Promise<boolean> {
  const { data, error } = await supabase.rpc("set_session_mock", {
    p_chat_id: chatId,
    p_mock_id: mockId,
  });
  if (error) failed("Setting the session's Mock exam", error);
  return data === true;
}

/**
 * Gives the Chat's new Study session the length the Student chose
 * (`set_session_minutes`). False, changing nothing, for any other length
 * or once the session has a length or a Question.
 */
export async function setSessionMinutes(
  supabase: Supabase,
  chatId: string,
  minutes: number,
): Promise<boolean> {
  const { data, error } = await supabase.rpc("set_session_minutes", {
    p_chat_id: chatId,
    p_minutes: minutes,
  });
  if (error) failed("Setting the session's length", error);
  return data === true;
}

/**
 * Ends the Chat's running Study session at `at`, starts generating the
 * Course's review stock and its next Topic's (#183) and starts closing the session (#187).
 * False when there is none to end: no session, or one that ended already.
 */
export async function endSession(
  supabase: Supabase,
  chatId: string,
  at: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from("study_sessions")
    .update({ ended_at: at })
    .eq("chat_id", chatId)
    .is("ended_at", null)
    .select("id, course_id");
  if (error) failed("Ending the Study session", error);
  const ended = data[0];
  if (!ended) return false;
  // Loaded on use: `workflow/api` fails to import in the component tests
  // that reach this module through the Server Actions
  // (docs/agents/notes/workflow-imports.md).
  const [{ queueSessionEndGeneration }, { startSessionClose }] =
    await Promise.all([
      import("@/features/study/server/problem-generation"),
      import("@/features/study/server/session-close"),
    ]);
  // The close starts first: it never throws, and a failing generation
  // queue must not leave the session without its notes.
  await startSessionClose(ended.id);
  await queueSessionEndGeneration(supabase, ended.course_id);
  return true;
}

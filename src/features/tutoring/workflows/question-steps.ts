import "server-only";
import type { ModelMessage } from "ai";
import {
  earlierText,
  questionStart,
  type AskedTask,
} from "@/features/tutoring/ai/question";
import {
  aroundText,
  studentText,
  topicText,
} from "@/features/tutoring/ai/topic-messages";
import { chapterFile } from "@/features/tutoring/domain/chapter";
import { closedParts } from "@/features/tutoring/domain/course-map";
import type { FigurePage } from "@/features/tutoring/domain/figures";
import {
  contents,
  passagesFor,
  sheet,
} from "@/features/tutoring/domain/passages";
import { isBefore } from "@/features/tutoring/domain/session";
import { chatSchema } from "@/features/tutoring/schemas";
import { readFiles } from "@/features/tutoring/server/course-files";
import type { ChatEntry } from "@/features/tutoring/types";
import {
  done,
  eventOf,
  lastTask,
  loadCourse,
  loadTopic,
  openTask,
  type TopicSession,
} from "@/features/tutoring/workflows/topic-loading";
import type { Turn } from "@/features/tutoring/workflows/turn-steps";
import { recordEvent } from "@/features/tracking/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/database.types";
import { failed } from "@/lib/supabase/failed";
import type { AdminSupabase } from "@/lib/supabase/types";

/** The steps of `answer-question.ts`, on the rules of `topic-steps.ts`. */

/** A longer conversation starts anew, so that no call grows without a limit. */
const MOST_CHARS = 300_000;

async function loadConversation(admin: AdminSupabase, { id }: TopicSession) {
  const { data, error } = await admin
    .from("sessions")
    .select("messages, chat")
    .eq("id", id)
    .single();
  if (error) failed("Loading the conversation", error);
  return {
    messages: data.messages as unknown as ModelMessage[],
    chat: chatSchema.parse(data.chat),
  };
}

/**
 * The stored conversation with the new question. It starts anew when what the
 * tutor may know has changed, such as a task that is open now or an exam that
 * the Student keeps since: what a tool showed before is out of it then.
 */
function messagesFor(
  start: string,
  { messages, chat }: { messages: ModelMessage[]; chat: ChatEntry[] },
  /** When the Student last kept an exam: what was said before may quote it. */
  keptSince: string | null,
): ModelMessage[] {
  const question = chat.at(-1)!.text;
  const [first] = messages;
  const goesOn =
    typeof first?.content === "string" &&
    first.content.startsWith(`${start}\n\n`) &&
    JSON.stringify(messages).length < MOST_CHARS;
  if (goesOn) return [...messages, { role: "user", content: question }];
  const said = chat.slice(0, -1);
  const from = said.findIndex(
    (entry) =>
      entry.from === "student" &&
      (keptSince === null ||
        (entry.at !== undefined && !isBefore(entry.at, keptSince))),
  );
  const earlier = from === -1 ? "" : earlierText(said.slice(from));
  return [
    {
      role: "user",
      content: `${start}${earlier}\n\nTHE STUDENT ASKS\n${question}`,
    },
  ];
}

/** What the first call of the reply is sent; null when the turn is over. */
export async function openQuestion(run: Turn): Promise<{
  messages: ModelMessage[];
  figures: FigurePage[];
} | null> {
  "use step";
  const admin = createAdminClient();
  const session = await loadTopic(admin, run);
  if (!session) return null;
  const course = await loadCourse(admin, session);
  if (!course) throw new Error("The topic of this question is gone.");
  const { map, relevant, plan, topic, passages } = course;
  const name = chapterFile(topic.id);
  const [conversation, task, { [name]: chapter }] = await Promise.all([
    loadConversation(admin, session),
    lastTask(admin, session, course),
    readFiles(admin, session.courseId, [name]),
  ]);
  if (conversation.chat.at(-1)?.from !== "student") return null;
  const open = await openTask(admin, session, task);
  const asked: AskedTask | null =
    open === "looked for"
      ? { isExplanation: false, text: null, earlier: [], closed: null }
      : task && {
          isExplanation: task.kind === "explain",
          text: task.text,
          earlier: task.earlier,
          closed: open ? null : task,
        };
  const own = passagesFor(topic, relevant, passages);
  const start = questionStart({
    topic: topicText(relevant, topic),
    around: aroundText(map, topic),
    student: studentText(plan, topic, null),
    pages: sheet(own.lecture),
    exercises: sheet([...own.exercises, ...own.openers], { most: 12_000 }),
    contents: contents(map, plan.keptParts),
    closed: closedParts(map, plan.keptParts)
      .filter(({ kind }) => kind === "exam")
      .map(({ title }) => title),
    chapter: chapter ?? null,
    task: asked,
  });
  return {
    messages: messagesFor(start, conversation, plan.keptSince),
    figures: open === "given" && task ? task.figures : [],
  };
}

async function endTurn(
  run: Turn,
  entry: ChatEntry,
  messages?: ModelMessage[],
): Promise<void> {
  const admin = createAdminClient();
  const session = await loadTopic(admin, run);
  if (!session) return;
  const { chat } = await loadConversation(admin, session);
  const { error } = await admin
    .from("sessions")
    .update({
      ...done,
      chat: [...chat, { ...entry, at: new Date().toISOString() }],
      ...(messages && { messages: messages as unknown as Json[] }),
      heartbeat_at: new Date().toISOString(),
    })
    .eq("id", run.sessionId)
    .eq("turn", run.turn);
  if (error) failed("Storing the reply", error);
  await recordEvent(admin, {
    ...eventOf(session),
    ...(entry.from === "tutor"
      ? { type: "tutor_replied", data: { text: entry.text } }
      : { type: "reply_failed", data: { reason: entry.text } }),
  });
}

/** Gives the Student the reply. Only now the conversation is stored. */
export async function storeReply(
  run: Turn,
  text: string,
  messages: ModelMessage[],
): Promise<void> {
  "use step";
  await endTurn(run, { from: "tutor", text }, messages);
}

/** Says why there is no reply; the question can be sent again. */
export async function failQuestion(run: Turn, reason: string): Promise<void> {
  "use step";
  await endTurn(run, { from: "app", text: reason });
}

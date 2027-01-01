import "server-only";
import type { ModelMessage, StepResult, ToolSet } from "ai";
import type { z } from "zod";
import {
  AS_SUGGESTED,
  briefingCallSettings,
  planToolSchema,
} from "@/features/tutoring/ai/briefing";
import {
  goneExams,
  oldExams,
  type Part,
  type CourseMap,
} from "@/features/tutoring/domain/course-map";
import {
  groupText,
  groupViews,
  isWithoutTasks,
} from "@/features/tutoring/domain/exercise-groups";
import { planSchema, type Plan } from "@/features/tutoring/domain/plan";
import {
  exerciseSheets,
  relevantMap,
  withTwins,
} from "@/features/tutoring/domain/relevance";
import { chatSchema } from "@/features/tutoring/schemas";
import {
  PLAN_FILE,
  readCourseFiles,
  writeCourseFile,
} from "@/features/tutoring/server/course-files";
import type { ChatEntry } from "@/features/tutoring/types";
import { recordEvent } from "@/features/tracking/server";
import {
  meteredStream,
  RATE_LIMITED_STEP_RETRIES,
} from "@/features/usage/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/database.types";
import { failed } from "@/lib/supabase/failed";
import type { AdminSupabase } from "@/lib/supabase/types";

export type Turn = {
  sessionId: string;
  turn: number;
  /** Work for later, which goes on when the turn is over. */
  isAhead?: boolean;
};

const NO_REPLY = "The reply did not arrive.";

class CallFailed extends Error {}

type Session = {
  id: string;
  owner: string;
  courseId: string;
  messages: ModelMessage[];
  chat: ChatEntry[];
};

/** The session, if it still waits for the reply to this turn. */
async function loadSession(
  admin: AdminSupabase,
  { sessionId, turn }: Turn,
): Promise<Session | null> {
  const { data, error } = await admin
    .from("sessions")
    .update({ heartbeat_at: new Date().toISOString() })
    .eq("id", sessionId)
    .eq("turn", turn)
    .eq("working", true)
    .select("id, owner, course_id, messages, chat")
    .maybeSingle();
  if (error) failed("Loading the session", error);
  return (
    data && {
      id: data.id,
      owner: data.owner,
      courseId: data.course_id,
      messages: data.messages as unknown as ModelMessage[],
      chat: chatSchema.parse(data.chat),
    }
  );
}

const eventOf = ({ id, owner, courseId }: Session) => ({
  studentId: owner,
  courseId,
  run: { kind: "session" as const, id },
});

/**
 * One model call of a reply. "again" when it used a tool, whose result the
 * model has to see; "done" when the Student has the reply, or the turn is
 * over for another reason. `last` ends the reply with what there is.
 */
export async function replyStep(
  run: Turn,
  last: boolean,
): Promise<"again" | "done"> {
  "use step";
  const admin = createAdminClient();
  const session = await loadSession(admin, run);
  if (!session) return "done";

  let result: Awaited<ReturnType<typeof meteredStream>>;
  try {
    result = await meteredStream(
      admin,
      {
        studentId: session.owner,
        task: "briefing",
        courseId: session.courseId,
        run: { kind: "session", id: session.id },
        callFailed: (error) => {
          throw new CallFailed(String(error), { cause: error });
        },
      },
      { ...briefingCallSettings(), messages: session.messages },
    );
  } catch (error) {
    if (!(error instanceof CallFailed)) throw error;
    console.error("The tutor's call failed:", error);
    await endWithFailure(admin, run, session, NO_REPLY);
    return "done";
  }
  if (!result.ok) {
    await endWithFailure(admin, run, session, result.reason);
    return "done";
  }

  const { reply } = result;
  const results = await toolResults(admin, session, reply);
  const messages = [
    ...session.messages,
    ...reply.response.messages,
    ...(results.length > 0
      ? [{ role: "tool" as const, content: results }]
      : []),
  ];
  if (reply.toolCalls.length > 0 && !last) {
    await store(admin, run, { messages });
    return "again";
  }
  const text = reply.text.trim() || earlierText(session.messages);
  if (!text) {
    await endWithFailure(admin, run, session, NO_REPLY);
    return "done";
  }
  await store(admin, run, {
    messages,
    chat: [...session.chat, { from: "tutor", text }],
    working: false,
  });
  await recordEvent(admin, {
    ...eventOf(session),
    type: "tutor_replied",
    data: { text },
  });
  return "done";
}
replyStep.maxRetries = RATE_LIMITED_STEP_RETRIES;

/** Ends the turn after an error no attempt of the step got past. */
export async function failReply(run: Turn): Promise<void> {
  "use step";
  const admin = createAdminClient();
  const session = await loadSession(admin, run);
  if (session) await endWithFailure(admin, run, session, NO_REPLY);
}

async function endWithFailure(
  admin: AdminSupabase,
  run: Turn,
  session: Session,
  reason: string,
): Promise<void> {
  await store(admin, run, {
    chat: [...session.chat, { from: "app", text: reason }],
    working: false,
  });
  await recordEvent(admin, {
    ...eventOf(session),
    type: "reply_failed",
    data: { reason },
  });
}

async function store(
  admin: AdminSupabase,
  { sessionId, turn }: Turn,
  values: {
    messages?: ModelMessage[];
    chat?: ChatEntry[];
    working?: boolean;
  },
): Promise<void> {
  const { messages, ...others } = values;
  const { error } = await admin
    .from("sessions")
    .update({
      ...others,
      ...(messages && { messages: messages as unknown as Json[] }),
      heartbeat_at: new Date().toISOString(),
    })
    .eq("id", sessionId)
    .eq("turn", turn);
  if (error) failed("Storing the reply", error);
}

/**
 * What the tutor wrote beside a tool call of this reply, for a reply whose
 * last call says nothing. Otherwise the last text counts alone, because it
 * mostly says the same again.
 */
function earlierText(messages: ModelMessage[]): string {
  const start = messages.findLastIndex(({ role }) => role === "user");
  for (const { role, content } of messages.slice(start + 1).toReversed()) {
    if (role !== "assistant") continue;
    const text =
      typeof content === "string"
        ? content
        : content
            .flatMap((part) => (part.type === "text" ? [part.text] : []))
            .join("\n\n");
    if (text.trim()) return text.trim();
  }
  return "";
}

/**
 * Runs the tools a call asked for; each gets a result, also a refused one.
 * The AI SDK has already answered a call with invalid input or an unknown
 * name, and a call must not have two results.
 */
async function toolResults(
  admin: AdminSupabase,
  session: Session,
  reply: StepResult<ToolSet>,
) {
  const answered = new Set(
    reply.response.messages.flatMap(({ role, content }) =>
      role === "tool"
        ? content.flatMap((part) =>
            part.type === "tool-result" ? [part.toolCallId] : [],
          )
        : [],
    ),
  );
  const results = [];
  for (const call of reply.toolCalls) {
    if (answered.has(call.toolCallId)) continue;
    const value =
      reply.finishReason === "length"
        ? "Not run: your reply was cut off. Send a shorter one."
        : call.toolName === "plan"
          ? await savePlan(admin, session, call.input)
          : `There is no tool "${call.toolName}". You have only \`plan\`.`;
    results.push({
      type: "tool-result" as const,
      toolCallId: call.toolCallId,
      toolName: call.toolName,
      output: { type: "text" as const, value },
    });
  }
  return results;
}

const named = (parts: readonly Part[]) =>
  parts.map(({ id, title }) => `${id} ${title}`).join(", ") || "nothing";

/**
 * What the Student decided about the groups of exercises, with what they say
 * now. It holds until they change it, also for a group that is empty by now,
 * and saying the same again is no new decision.
 */
function decisionsNow(
  map: CourseMap,
  before: Pick<Plan, "groupWeights" | "wholeGroups"> | null,
  wanted: z.infer<typeof planToolSchema>["exercise_groups"],
): Pick<Plan, "groupWeights" | "wholeGroups"> {
  const decided = new Map(Object.entries(before?.groupWeights ?? {}));
  const whole = new Set(before?.wholeGroups);
  for (const { id, counts } of wanted) {
    if (counts === decided.get(id)) continue;
    whole.delete(id);
    if (counts === AS_SUGGESTED) decided.delete(id);
    else {
      decided.set(id, counts);
      if (isWithoutTasks(map, id)) whole.add(id);
    }
  }
  return {
    groupWeights: Object.fromEntries(decided),
    wholeGroups: [...whole],
  };
}

/** The tool `plan`: stores the plan and tells the model what was saved. */
async function savePlan(
  admin: AdminSupabase,
  session: Session,
  input: unknown,
): Promise<string> {
  const parsed = planToolSchema.safeParse(input);
  if (!parsed.success) {
    return `Not saved: ${parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ")}. Correct it and call \`plan\` again.`;
  }
  const examDate =
    parsed.data.exam_date === "unknown" ? null : parsed.data.exam_date;
  if (!planSchema.shape.examDate.safeParse(examDate).success) {
    return `Not saved: exam_date "${examDate}" is no day of the calendar as YYYY-MM-DD. If the student named no exact day, ask or give "unknown". Then call \`plan\` again.`;
  }
  const { map, plan: before } = await readCourseFiles(admin, session.courseId);
  if (!map) return "Not saved: this course has no topics yet.";
  const wanted = parsed.data;
  const topicIds = map.topics.map(({ id }) => id);
  const exams = [...oldExams(map).map(({ part }) => part), ...goneExams(map)];
  const sheets = exerciseSheets(map);
  const canCount = [...oldExams(map).map(({ part }) => part), ...sheets];
  const groups = groupViews(map);
  const unknown = [
    ...[
      wanted.briefly,
      wanted.leave_out,
      wanted.known,
      ...wanted.new_in_exam.map(({ topics }) => topics),
    ]
      .flat()
      .filter((id) => !topicIds.includes(id)),
    ...wanted.keep_for_end.filter(
      (id) =>
        !exams.some((exam) => exam.id === id) &&
        !before?.keptParts.includes(id),
    ),
    ...wanted.not_relevant.filter(
      // Also one that is gone: the tutor has to see what is left of it.
      (id) => !canCount.some((part) => part.id === id),
    ),
    ...wanted.exercise_groups
      .map(({ id }) => id)
      .filter((id) => !groups.some((group) => group.id === id)),
  ];
  if (unknown.length > 0) {
    return `Not saved: ${unknown.join(", ")} is no id of this course. Topics are ${topicIds[0]} to ${topicIds.at(-1)}, old exams ${exams.map(({ id }) => id).join(", ") || "none"}, exercise sheets ${sheets.map(({ id }) => id).join(", ") || "none"}, exercise groups ${groups.map(({ id }) => id).join(", ") || "none"}. Not relevant so far: ${named(withTwins(map, before?.notRelevant ?? []))}. Call \`plan\` again.`;
  }
  const both = wanted.keep_for_end.filter((id) =>
    wanted.not_relevant.includes(id),
  );
  if (both.length > 0) {
    return `Not saved: ${both.join(", ")} is in keep_for_end and in not_relevant. An exam that isn't relevant is no rehearsal: ask the student which of the two they mean, then call \`plan\` again.`;
  }
  const less = [...wanted.briefly, ...wanted.leave_out].filter((id) =>
    wanted.new_in_exam.some(({ topics }) => topics.includes(id)),
  );
  if (less.length > 0) {
    return `Not saved: ${less.join(", ")} prepares for what is new in the exam, and is in briefly or leave_out. Keep it in depth, or take it out of new_in_exam if the student asked for less of it. Then call \`plan\` again.`;
  }
  const announcedNew = wanted.new_in_exam
    .map(({ what, topics }) => {
      const titles = map.topics
        .filter(({ id }) => topics.includes(id))
        .map(({ title }) => title);
      return `${what} (prepared for by: ${titles.join(", ") || "no topic yet"})`;
    })
    .join("; ");
  const kept = map.parts.filter(
    ({ id }) =>
      wanted.keep_for_end.includes(id) ||
      // One that the tutor wasn't told about is no choice.
      (before?.keptParts.includes(id) && !exams.some((exam) => exam.id === id)),
  );
  // With its twins, which would count again once its own file is deleted.
  const notRelevant = withTwins(map, wanted.not_relevant);
  const plan: Plan = {
    examDate,
    hoursPerWeek: wanted.hours_per_week > 0 ? wanted.hours_per_week : null,
    goal: wanted.goal,
    background: wanted.background,
    wishes: wanted.wishes,
    briefly: wanted.briefly,
    leftOut: wanted.leave_out,
    known: wanted.known,
    keptParts: kept.map(({ id }) => id),
    notRelevant: notRelevant.map(({ id }) => id),
    ...decisionsNow(map, before, wanted.exercise_groups),
    keptSince: kept.every(({ id }) => before?.keptParts.includes(id))
      ? kept.length > 0
        ? before!.keptSince
        : null
      : new Date().toISOString(),
    confirmed: false,
  };
  const released = map.parts.filter(
    ({ id }) =>
      before?.keptParts.includes(id) &&
      !plan.keptParts.includes(id) &&
      !plan.notRelevant.includes(id),
  );
  const exercises = groupViews(relevantMap(map, plan), plan.groupWeights)
    .map((group) => `${group.name} ${groupText(group)}`)
    .join("; ");
  await writeCourseFile(
    admin,
    { id: session.courseId, owner: session.owner },
    PLAN_FILE,
    JSON.stringify(plan, null, 1),
  );
  await recordEvent(admin, {
    ...eventOf(session),
    type: "plan_saved",
    data: plan,
  });
  return `Saved, and the student sees it under your reply with a button to confirm. Exam date: ${plan.examDate ?? "unknown"}. Kept for the end: ${kept.map(({ title }) => title).join(", ") || "nothing"}. Not relevant: ${notRelevant.map(({ title }) => title).join(", ") || "nothing, so every old exam and sheet counts"}. ${announcedNew ? `New in the exam: ${announcedNew}. ` : ""}${exercises ? `The exercises count: ${exercises}. ` : ""}${released.length > 0 ? `No longer kept, so its tasks and solutions are open now: ${released.map(({ title }) => title).join(", ")}. If the student didn't ask for that, call \`plan\` again. ` : ""}Now sum it up for them.`;
}

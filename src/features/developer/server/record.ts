import "server-only";
import { z } from "zod";
import { TASK_TEXTS } from "@/features/developer/server/task-defaults";
import type {
  CallDetail,
  CallRecord,
  Conversation,
  EventRecord,
  Overview,
  Run,
  RunSummary,
  RunTopics,
  TimelineEntry,
} from "@/features/developer/types";
import { parseStory } from "@/features/ingestion/server";
import {
  attemptsOf,
  isWithin,
  loadChunks,
  namesSent,
  openPassages,
  preparationStory,
  readCourseFiles,
  topicsByMaterial,
  tutoringStory,
  tutoringTaskText,
} from "@/features/tutoring/server";
import { conversationsOf, openingsOf } from "@/lib/ai/conversations";
import { recordedCall } from "@/lib/ai/recorded-call";
import type { StepText } from "@/lib/run-story";
import { allRows } from "@/lib/supabase/all-rows";
import type { Tables } from "@/lib/supabase/database.types";
import { failed } from "@/lib/supabase/failed";
import { createClient } from "@/lib/supabase/server";
import type { Supabase } from "@/lib/supabase/types";

/**
 * Reads the record of what the app did (ADR 0012) as the signed-in account.
 * Row Level Security gives a developer their own rows and nobody else's.
 */

const LATEST_EVENTS = 200;

const CALL_COLUMNS =
  "id, task, model_id, run_kind, run_id, course_id, effort, prompt_version, app_commit, input_tokens, cached_input_tokens, output_tokens, reasoning_tokens, cost_usd, gateway_cost_usd, estimated, finish_reason, failure, created_at, finished_at";
const EVENT_COLUMNS = "id, type, run_kind, run_id, course_id, data, created_at";

const isUuid = (id: string) => z.uuid().safeParse(id).success;

const toCall = (row: Omit<Tables<"ai_usage">, "owner">) =>
  ({
    id: row.id,
    task: row.task,
    modelId: row.model_id,
    runId: row.run_id,
    courseId: row.course_id,
    effort: row.effort,
    promptVersion: row.prompt_version,
    appCommit: row.app_commit,
    inputTokens: row.input_tokens,
    cachedInputTokens: row.cached_input_tokens,
    outputTokens: row.output_tokens,
    reasoningTokens: row.reasoning_tokens,
    costUsd: Number(row.cost_usd),
    gatewayCostUsd:
      row.gateway_cost_usd === null ? null : Number(row.gateway_cost_usd),
    estimated: row.estimated,
    finishReason: row.finish_reason,
    failure: row.failure,
    startedAt: row.created_at,
    finishedAt: row.finished_at,
  }) satisfies CallRecord;

const toEvent = (
  row: Pick<
    Tables<"events">,
    "id" | "type" | "run_id" | "course_id" | "data" | "created_at"
  >,
) =>
  ({
    id: row.id,
    type: row.type,
    runId: row.run_id,
    courseId: row.course_id,
    data: row.data,
    at: row.created_at,
  }) satisfies EventRecord;

const time = (at: string) => new Date(at).getTime();

export async function getOverview(): Promise<Overview> {
  const supabase = await createClient();
  const [callRows, eventRows, runEvents, courses, materials] =
    await Promise.all([
      allRows("Loading the AI calls", (from, to) =>
        supabase
          .from("ai_usage")
          .select(CALL_COLUMNS)
          .order("created_at")
          .order("id")
          .range(from, to),
      ),
      supabase
        .from("events")
        .select(EVENT_COLUMNS)
        // One for each stored answer, up to a hundred in a preparation.
        .neq("type", "answer_reused")
        .order("created_at", { ascending: false })
        .limit(LATEST_EVENTS),
      // All of them: a run that made no call is known only by its events.
      allRows("Loading the runs' events", (from, to) =>
        supabase
          .from("events")
          .select("id, type, run_kind, run_id, course_id, created_at")
          .not("run_id", "is", null)
          .order("created_at")
          .order("id")
          .range(from, to),
      ),
      allRows("Loading the Courses", (from, to) =>
        supabase.from("courses").select("id, name").order("id").range(from, to),
      ),
      allRows("Loading the Materials", (from, to) =>
        supabase
          .from("materials")
          .select("id, name, course_id")
          .order("id")
          .range(from, to),
      ),
    ]);
  if (eventRows.error) failed("Loading the events", eventRows.error);

  const calls = callRows.map(toCall);
  const events = eventRows.data.map(toEvent);
  const courseNames = Object.fromEntries(
    courses.map(({ id, name }) => [id, name]),
  );
  const materialById = new Map(materials.map((row) => [row.id, row]));

  const kinds = new Map(
    [...callRows, ...runEvents].map((row) => [row.run_id, row.run_kind]),
  );
  const callsByRun = Map.groupBy(calls, (call) => call.runId);
  const eventsByRun = Map.groupBy(runEvents, (event) => event.run_id);
  const runIds = new Set([...callsByRun.keys(), ...eventsByRun.keys()]);
  const runs = [...runIds]
    .filter((id) => id !== null)
    .map((id): RunSummary => {
      const material = materialById.get(id);
      const runCalls = callsByRun.get(id) ?? [];
      const courseId =
        material?.course_id ??
        runCalls[0]?.courseId ??
        eventsByRun.get(id)?.[0]?.course_id;
      const courseName = (courseId && courseNames[courseId]) || null;
      const kind = kinds.get(id) ?? "parse";
      return {
        id,
        kind,
        name: kind === "parse" ? (material?.name ?? null) : courseName,
        courseName,
        calls: runCalls,
        preparations: (eventsByRun.get(id) ?? []).filter(
          ({ type }) => type === "preparation_started",
        ).length,
        // Both come oldest first.
        lastAt: [
          runCalls.at(-1)?.startedAt,
          eventsByRun.get(id)?.at(-1)?.created_at,
        ]
          .filter((at) => at !== undefined)
          .toSorted((a, b) => time(a) - time(b))
          .at(-1)!,
      };
    })
    .toSorted((a, b) => time(b.lastAt) - time(a.lastAt));
  return { calls, runs, events, courseNames };
}

/**
 * One run with its explanation, or null when nothing is recorded. Of a Course
 * that was prepared several times it is one preparation, the last by default.
 */
export async function getRun(
  runId: string,
  wanted?: number,
): Promise<Run | null> {
  if (!isUuid(runId)) return null;
  const supabase = await createClient();
  const [callRows, eventRows, material] = await Promise.all([
    allRows("Loading the run's AI calls", (from, to) =>
      supabase
        .from("ai_usage")
        .select(CALL_COLUMNS)
        .eq("run_id", runId)
        .order("created_at")
        .order("id")
        .range(from, to),
    ),
    allRows("Loading the run's events", (from, to) =>
      supabase
        .from("events")
        .select(EVENT_COLUMNS)
        .eq("run_id", runId)
        .order("created_at")
        .order("id")
        .range(from, to),
    ),
    supabase
      .from("materials")
      .select("name, course_id")
      .eq("id", runId)
      .maybeSingle(),
  ]);
  if (material.error) failed("Loading the run's Material", material.error);

  const calls = callRows.map(toCall);
  const events = eventRows.map(toEvent);
  const rows = [...callRows, ...eventRows];
  const kind = rows[0]?.run_kind ?? "parse";
  const attempts =
    kind === "prepare"
      ? attemptsOf(
          calls.map((call) => ({ ...call, at: call.startedAt })),
          events,
        )
      : [];
  const attempt =
    attempts.find(({ number }) => number === wanted) ?? attempts.at(-1) ?? null;
  const isShown = (entry: { at: string }) =>
    !attempt || isWithin(attempt, entry);
  const timeline: TimelineEntry[] = [
    ...calls.map((call) => ({
      kind: "call" as const,
      at: call.startedAt,
      call,
    })),
    ...events
      .filter(({ type }) => type !== "answer_reused")
      .map((event) => ({ kind: "event" as const, at: event.at, event })),
  ]
    .filter(isShown)
    .toSorted((a, b) => time(a.at) - time(b.at));
  if (timeline.length === 0 && !material.data) return null;
  const courseId =
    material.data?.course_id ??
    rows.find((row) => row.course_id !== null)?.course_id ??
    null;
  const told = calls.filter(
    ({ id }) =>
      !attempt || attempt.calls.includes(id) || attempt.reused.includes(id),
  );
  const [name, contents, files] = await Promise.all([
    kind === "parse" ? (material.data?.name ?? null) : courseName(courseId),
    contentsOf(supabase, told),
    // Only the topics of the last preparation are stored.
    attempts.at(-1)?.outcome === "ready"
      ? readCourseFiles(supabase, runId)
      : null,
  ]);
  const conversations = conversationsOf(
    told.map((call) => ({ ...call, contents: contents.get(call.id) ?? null })),
  );
  const openings = openingsOf(conversations);
  const recorded = told.map((call) => ({
    ...recordedCall(call, contents.get(call.id)),
    startedAt: call.startedAt,
    finishedAt: call.finishedAt,
    opening: openings.get(call.id)!,
  }));
  const toolsOf = new Map(recorded.map(({ id, tools }) => [id, tools]));
  return {
    id: runId,
    kind,
    name,
    courseId,
    materialId: material.data ? runId : null,
    timeline,
    story: attempt
      ? preparationStory(attempt, recorded)
      : kind === "parse" && timeline.length > 0
        ? parseStory(events, recorded)
        : tutoringStory(kind, events, recorded),
    calls: Object.fromEntries(told.map((call) => [call.id, call])),
    conversations: conversations.map((conversation) => ({
      calls: conversation.map(({ id }) => id),
      tools: conversation.flatMap(({ id: call }) =>
        (toolsOf.get(call) ?? []).map((name) => ({ call, name })),
      ),
    })),
    attempts,
    attempt,
    hasTopics: Boolean(files?.map),
  };
}

/** Few enough ids for one request's URL. */
const CALLS_PER_REQUEST = 100;

type Contents = NonNullable<CallDetail["contents"]>;

/** What the calls were sent and answered, by their ids. */
async function contentsOf(
  supabase: Supabase,
  calls: CallRecord[],
): Promise<Map<string, Contents>> {
  const parts = Array.from(
    { length: Math.ceil(calls.length / CALLS_PER_REQUEST) },
    (_, at) =>
      calls.slice(at * CALLS_PER_REQUEST, (at + 1) * CALLS_PER_REQUEST),
  );
  const loaded = await Promise.all(
    parts.map((part) =>
      supabase
        .from("ai_call_contents")
        .select("call_id, request, response")
        .in(
          "call_id",
          part.map(({ id }) => id),
        ),
    ),
  );
  return new Map(
    loaded.flatMap(({ data, error }) => {
      if (error) failed("Loading what the AI calls held", error);
      return data.map(({ call_id, ...contents }) => [call_id, contents]);
    }),
  );
}

/** A Course's stored topics beside its Materials, or null without topics. */
export async function getRunTopics(runId: string): Promise<RunTopics | null> {
  if (!isUuid(runId)) return null;
  const supabase = await createClient();
  const [name, { map }, chunks] = await Promise.all([
    courseName(runId),
    readCourseFiles(supabase, runId),
    loadChunks(supabase, runId),
  ]);
  return (
    map && {
      runId,
      courseName: name,
      map,
      materials: topicsByMaterial(map, openPassages(map, chunks, [])),
    }
  );
}

async function courseName(courseId: string | null): Promise<string | null> {
  if (courseId === null) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("courses")
    .select("name")
    .eq("id", courseId)
    .maybeSingle();
  if (error) failed("Loading the run's Course", error);
  return data?.name ?? null;
}

/** One AI call with everything it was sent and answered. */
export async function getCall(callId: string): Promise<CallDetail | null> {
  if (!isUuid(callId)) return null;
  const supabase = await createClient();
  const [call, contents] = await Promise.all([
    supabase
      .from("ai_usage")
      .select(CALL_COLUMNS)
      .eq("id", callId)
      .maybeSingle(),
    supabase
      .from("ai_call_contents")
      .select("request, response")
      .eq("call_id", callId)
      .maybeSingle(),
  ]);
  if (call.error) failed("Loading the AI call", call.error);
  if (contents.error) failed("Loading what the AI call held", contents.error);
  if (!call.data) return null;
  return { call: toCall(call.data), contents: contents.data };
}

/** The conversation that a call belongs to, with everything it held. */
export async function getConversation(
  callId: string,
): Promise<Conversation | null> {
  const detail = await getCall(callId);
  if (!detail) return null;
  const { task, runId } = detail.call;
  const supabase = await createClient();
  // A conversation never leaves its run and its task.
  const rows = runId
    ? await allRows("Loading the conversation's AI calls", (from, to) =>
        supabase
          .from("ai_usage")
          .select(CALL_COLUMNS)
          .eq("run_id", runId)
          .eq("task", task)
          .order("created_at")
          .order("id")
          .range(from, to),
      )
    : [];
  const calls = rows.map(toCall);
  const contents = await contentsOf(supabase, calls);
  const details = calls.map((call) => ({
    call,
    contents: contents.get(call.id) ?? null,
  }));
  const found = conversationsOf(
    details.map((each) => ({ ...each.call, contents: each.contents })),
  ).find((conversation) => conversation.some(({ id }) => id === callId));
  const texts: Partial<Record<string, StepText>> = TASK_TEXTS;
  return {
    calls: found?.map(({ id, ...place }) => ({
      ...details.find(({ call }) => call.id === id)!,
      ...place,
    })) ?? [{ ...detail, after: null, again: false, known: 0 }],
    text: texts[task] ?? tutoringTaskText(task),
    names: detail.contents
      ? namesSent(recordedCall(detail.call, detail.contents))
      : {},
  };
}

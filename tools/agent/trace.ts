import { parseArgs } from "node:util";
import {
  INGEST_TASK_TEXT,
  parseStory,
} from "@/features/ingestion/domain/parse-story";
import {
  courseMapSchema,
  MAP_FILE,
  placePages,
  uncovered,
} from "@/features/tutoring/domain/course-map";
import {
  attemptsOf,
  preparationStory,
  type Attempt,
} from "@/features/tutoring/domain/preparation-story";
import { namesSent } from "@/features/tutoring/domain/preparation-calls";
import { TUTORING_TASK_TEXTS } from "@/features/tutoring/domain/task-texts";
import { topicsByMaterial } from "@/features/tutoring/domain/topics-by-material";
import {
  answerParts,
  recordedCall,
  requestSettings,
  type ContentPart,
} from "@/lib/ai/recorded-call";
import { diagramText, type RunStory, type StepText } from "@/lib/run-story";
import { AgentError } from "./config";
import { readStaging } from "./staging";
import { runSql } from "./supabase";

/**
 * What the developer view shows of a run, as text for an agent. Both read the
 * same record and explain it with the same code (`preparation-story.ts`,
 * `parse-story.ts`), so neither can tell something else than the other.
 */

type Row = Record<string, unknown>;
type Read = (query: string) => Promise<Row[]>;

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const quotedId = (text: string | undefined) => {
  if (!text || !UUID.test(text)) {
    throw new AgentError(`"${text ?? ""}" is no id. \`trace\` lists the runs.`);
  }
  return `'${text}'`;
};

const at = (value: unknown) =>
  value instanceof Date ? value.toISOString() : String(value);
const minute = (value: unknown) => at(value).slice(0, 16).replace("T", " ");
export const usd = (cost: number) => `$${cost.toFixed(4)}`;

/** Queries the local database, or staging. */
export const readerOf = (staging = false): Read =>
  staging ? readStaging : async (query) => (await runSql(query)) as Row[];

export async function trace(args: string[]): Promise<string> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: { staging: { type: "boolean" }, attempt: { type: "string" } },
  });
  const read = readerOf(values.staging);
  const [run, view, topic] = positionals;
  if (!run) return listRuns(read);
  if (run === "call") return showCall(read, view);
  const loaded = await loadRun(read, run, values.attempt);
  if (view === "materials") return showMaterials(read, run, loaded);
  if (view === "topic") return showTopic(read, run, loaded, topic);
  if (view) throw new AgentError(`\`trace\` knows no "${view}".`);
  return showRun(loaded);
}

async function listRuns(read: Read): Promise<string> {
  const rows = await read(`
    select u.run_kind, u.run_id, coalesce(m.name, c.name, '(deleted)') as name,
           count(u.cost_usd) as calls, count(u.failure) as failed,
           coalesce(sum(u.cost_usd), 0) as cost, max(u.created_at) as last
    from (
      select run_kind, run_id, course_id, cost_usd, failure, created_at
      from public.ai_usage
      union all
      select run_kind, run_id, course_id, null, null, created_at
      from public.events
    ) u
    left join public.materials m on m.id = u.run_id
    left join public.courses c on c.id = u.course_id
    where u.run_id is not null
    group by 1, 2, 3 order by last desc limit 50`);
  if (rows.length === 0) return "(no runs)";
  return rows
    .map(
      ({ run_kind, run_id, name, calls, failed, cost, last }) =>
        `${minute(last)}  ${String(run_kind).padEnd(10)}${String(run_id)}  ${String(name)} · ${String(calls)} calls${Number(failed) > 0 ? `, ${String(failed)} failed` : ""} · ${usd(Number(cost))}`,
    )
    .join("\n");
}

type Loaded = Awaited<ReturnType<typeof loadRun>>;

async function loadRun(read: Read, run: string, wanted?: string) {
  const runId = quotedId(run);
  const calls = await read(
    `select id, task, run_kind, failure, cost_usd, created_at, finished_at from public.ai_usage where run_id = ${runId} order by created_at, id`,
  );
  const eventRows = await read(
    `select type, run_kind, data, created_at from public.events where run_id = ${runId} order by created_at, id`,
  );
  const events = eventRows.map(({ type, data, created_at }) => ({
    type: String(type),
    data,
    at: at(created_at),
  }));
  if (calls.length === 0 && events.length === 0) {
    throw new AgentError(`Nothing is recorded for the run ${run}.`);
  }
  // A run that stopped before its first call has only events.
  const kind = String((calls[0] ?? eventRows[0])?.run_kind ?? "parse");
  const moments = calls.map((call) => ({
    id: String(call.id),
    task: String(call.task),
    at: at(call.created_at),
    failure: call.failure === null ? null : String(call.failure),
  }));
  const attempts = kind === "prepare" ? attemptsOf(moments, events) : [];
  const attempt = wanted
    ? attempts.find(({ number }) => number === Number(wanted))
    : attempts.at(-1);
  if (wanted && !attempt) {
    throw new AgentError(`There are ${attempts.length} attempts.`);
  }
  const ids = attempt
    ? [...attempt.reused, ...attempt.calls]
    : moments.map((call) => call.id);
  const contents =
    ids.length === 0
      ? []
      : await read(
          `select call_id, request, response from public.ai_call_contents where call_id in (${ids.map(quotedId).join(", ")})`,
        );
  const recorded = moments
    .filter((call) => ids.includes(call.id))
    .map((call) =>
      recordedCall(
        call,
        contents.find(({ call_id }) => call_id === call.id) as Parameters<
          typeof recordedCall
        >[1],
      ),
    );
  return { kind, calls, events, attempts, attempt, recorded };
}

const explained = ({ does, gets, gives, then }: StepText) => [
  `does: ${does}`,
  `gets: ${gets}`,
  `gives: ${gives}`,
  `then: ${then}`,
];

function showRun({
  kind,
  calls,
  events,
  attempts,
  attempt,
  recorded,
}: Loaded): string {
  const costOf = (callId: string) =>
    Number(calls.find((call) => call.id === callId)?.cost_usd ?? 0);
  const failure = (callId: string) => {
    const text = calls.find((call) => call.id === callId)?.failure;
    return text ? ` · FAILED: ${String(text).slice(0, 200)}` : "";
  };
  const story = attempt
    ? preparationStory(attempt, recorded)
    : kind === "parse"
      ? parseStory(events, recorded)
      : null;
  if (!story) {
    // Nothing explains the steps of these runs, only their calls.
    return recorded
      .map((call) => `${call.id}  ${call.task}${failure(call.id)}`)
      .join("\n");
  }
  return [
    story.about,
    ...attempts.map((each) => attemptLine(each, each === attempt)),
    diagramText(story),
    ...steps(story, costOf, failure),
  ].join("\n\n");
}

const attemptLine = (attempt: Attempt, isShown: boolean) =>
  `${isShown ? "→" : " "} attempt ${attempt.number}, ${minute(attempt.startedAt)}: ${attempt.outcome}${attempt.topics === null ? "" : `, ${attempt.topics} topics`}${attempt.reason ? `, ${attempt.reason}` : ""} · ${attempt.calls.length} calls, ${attempt.reused.length} answers used again`;

const steps = (
  story: RunStory,
  costOf: (id: string) => number,
  failure: (id: string) => string,
) =>
  story.steps.map((step, index) =>
    [
      `## ${index + 1}. ${step.title} (${step.by === "ai" ? step.id : "our code"})`,
      ...explained(step),
      `in this run: ${step.gave ?? "didn't get that far, or had nothing to do"}`,
      ...step.calls.map(
        (call) =>
          `- ${call.id}  ${call.about} → ${call.gave} · ${call.reused ? "used again" : usd(costOf(call.id))}${failure(call.id)}`,
      ),
    ].join("\n"),
  );

async function showCall(read: Read, callId: string | undefined) {
  const [call] = await read(
    `select id, task, model_id, effort, failure, finish_reason, cost_usd, input_tokens, output_tokens, reasoning_tokens, created_at, finished_at from public.ai_usage where id = ${quotedId(callId)}`,
  );
  if (!call) throw new AgentError(`There is no call ${callId}.`);
  const [contents] = (await read(
    `select request, response from public.ai_call_contents where call_id = ${quotedId(callId)}`,
  )) as Array<NonNullable<Parameters<typeof recordedCall>[1]>>;
  const { sent, ...own } = recordedCall(
    { id: String(call.id), task: String(call.task), failure: null },
    contents,
  );
  const texts: Partial<Record<string, StepText>> = {
    ...TUTORING_TASK_TEXTS,
    ingest: INGEST_TASK_TEXT,
  };
  const text = texts[own.task];
  const names = Object.entries(namesSent({ ...own, sent }));
  return [
    `# ${text?.title ?? own.task} (${own.task})`,
    ...(text ? explained(text) : []),
    `${String(call.model_id)} · effort ${String(call.effort)} · ${String(call.input_tokens)} tokens in, ${String(call.output_tokens)} out, ${String(call.reasoning_tokens)} of them reasoning · ${usd(Number(call.cost_usd))} · ended with ${String(call.finish_reason)}`,
    ...(call.failure ? [`FAILED: ${String(call.failure)}`] : []),
    "\n## Instructions\n",
    (contents && requestSettings(contents.request).instructions) ?? "(gone)",
    "\n## What went in\n",
    sent || "(gone)",
    "\n## What came out\n",
    ...(contents
      ? answerParts(contents.response, requestSettings(contents.request)).map(
          partText,
        )
      : ["(gone)"]),
    ...(names.length > 0
      ? [
          "\n## What its numbers stand for\n",
          ...names.map(([key, name]) => `${key}: ${name}`),
        ]
      : []),
  ].join("\n");
}

/** A part of an answer: also what broke off, and tools with their results. */
function partText(part: ContentPart): string {
  if (part.kind === "reasoning") return `(reasoning) ${part.text}\n`;
  if (part.kind === "broken")
    return `(broke off or is no valid JSON) ${part.text}`;
  if (part.kind === "text") return part.text;
  if (part.kind === "file") return `(file, ${part.mediaType})`;
  return JSON.stringify(part.value, null, 1);
}

/** The stored map, which is always that of the last finished preparation. */
async function storedMap(
  read: Read,
  run: string,
  { attempts, attempt }: Loaded,
) {
  if (attempt !== attempts.at(-1)) {
    throw new AgentError("Topics are stored only of the latest attempt.");
  }
  const [file] = await read(
    `select content from public.course_files where course_id = ${quotedId(run)} and name = '${MAP_FILE}'`,
  );
  if (!file || attempt?.outcome !== "ready") {
    throw new AgentError(
      "This needs a course whose latest preparation is finished.",
    );
  }
  const { data } = courseMapSchema.safeParse(JSON.parse(String(file.content)));
  if (!data) {
    throw new AgentError(
      "The stored map is of an earlier version of the app. Prepare the course again.",
    );
  }
  return data;
}

async function showMaterials(read: Read, run: string, loaded: Loaded) {
  const map = await storedMap(read, run, loaded);
  const name = ({ id: topicId, title }: { id: string; title: string }) =>
    `${topicId} ${title}`;
  const files = topicsByMaterial(map, []).map(({ name: file, parts }) =>
    [
      `# ${file}`,
      ...parts.flatMap(({ part, rows }) => [
        `## ${part.id} ${part.title} (${part.kind}, ${placePages(part.place)})`,
        ...rows.map((row) => {
          const at = placePages(row.place).padEnd(10);
          if (row.kind === "topic") return `${at}→ ${name(row.topic)}`;
          if (row.kind === "aside") return `${at}in no topic: ${row.why}`;
          return row.kind === "question"
            ? `${at}${row.question.id} ${row.question.label}: ${row.question.asks} → ${row.topic ? name(row.topic) : row.announced ? `no material yet: ${row.announced}` : "NO TOPIC"}`
            : `${at}solution of ${row.of.map(({ id }) => id).join(", ")}`;
        }),
      ]),
    ].join("\n"),
  );
  const list = (title: string, items: string[]) =>
    items.length > 0 ? [`# ${title}\n${items.join("\n")}`] : [];
  return [
    ...files,
    ...list(
      "Announced, but not uploaded",
      map.announced.map(({ title }) => title),
    ),
    ...list(
      "Questions that nothing here teaches",
      map.questions
        .filter(uncovered)
        .map(({ id, label, asks }) => `${id} ${label}: ${asks}`),
    ),
  ].join("\n\n");
}

async function showTopic(
  read: Read,
  run: string,
  loaded: Loaded,
  topicId: string | undefined,
) {
  const map = await storedMap(read, run, loaded);
  const topic = map.topics.find((each) => each.id === topicId);
  if (!topic) {
    throw new AgentError(`Give a topic from t1 to t${map.topics.length}.`);
  }
  const nameOf = (document: string) =>
    map.documents.find((each) => each.id === document)?.name ?? document;
  const callsOf = (partId: string, ...tasks: string[]) => {
    const part = map.parts.find((each) => each.id === partId);
    return tasks
      .flatMap((task) =>
        (part?.calls[task] ?? []).map((call) => `${task} ${call}`),
      )
      .join(", ");
  };
  return [
    `# ${topic.id} ${topic.title}`,
    `question: ${topic.question}`,
    `terms: ${topic.terms.join(", ") || "-"}`,
    `made by: ${callsOf(topic.part, "find_parts", "cut_topics")}`,
    `put in order by: ${map.calls.join_parts?.join(", ") || "no call"}`,
    "\n## Its passages",
    ...topic.places.map(
      ({ document, from, to, ...pages }) =>
        `${nameOf(document)}, ${placePages(pages)} (${document}.${from}-${to})`,
    ),
    "\n## Its questions, with the calls that listed and placed them",
    ...map.questions
      .filter((question) => question.topic === topic.id)
      .map(
        ({ id: questionId, label, asks, points, part, solutions }) =>
          `${questionId} ${label}: ${asks} (${points ?? "no"} points, ${solutions.length > 0 ? "with" : "without"} a printed solution) · ${callsOf(part, "list_tasks", "place_questions")}`,
      ),
  ].join("\n");
}

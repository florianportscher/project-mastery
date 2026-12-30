import { z } from "zod";
import {
  listSchema,
  partSchema,
  joinSchema,
  tasksSchema,
  gapsSchema,
  answered,
  pagesSent,
  entriesSent,
  topicLines,
} from "@/features/tutoring/domain/preparation-calls";
import {
  PREPARATION_CODE_TEXTS,
  TUTORING_TASK_TEXTS,
} from "@/features/tutoring/domain/task-texts";
import type { RecordedCall } from "@/lib/ai/recorded-call";
import {
  counted,
  pagesText,
  type RunStory,
  type StoryCall,
} from "@/lib/run-story";

/**
 * What a preparation did, read from its record alone: its events, and what
 * its AI calls were sent and answered. So it also explains preparations of
 * earlier versions of the app. It reads the prompts of `prepare-steps.ts`
 * line by line; the test runs a real preparation through it.
 */

type Moment = { id: string; task: string; at: string; failure: string | null };
type Happened = { type: string; data: unknown; at: string };

/** One preparation of a Course; all of them share the Course's run id. */
export type Attempt = {
  /** 1 for the first. */
  number: number;
  startedAt: string;
  /** When the next one started, or null for the last. */
  until: string | null;
  outcome: "ready" | "failed" | "unfinished";
  /** Why it failed. */
  reason: string | null;
  materials: string[];
  /** Topics in the finished map. */
  topics: number | null;
  /** Ids of its own calls, in the order they were made. */
  calls: string[];
  /** Calls of earlier attempts whose stored answers it used again. */
  reused: string[];
};

const startedSchema = z.object({ materials: z.array(z.string()) });
const finishedSchema = z.object({ topics: z.number() });
const failedSchema = z.object({ reason: z.string() });
const reusedSchema = z.object({
  task: z.string(),
  /** Null when the answer was stored without its call. */
  call: z.string().nullable(),
});

const time = (at: string) => new Date(at).getTime();

/** The preparations of a Course, the first one first. */
export function attemptsOf(
  calls: readonly Moment[],
  events: readonly Happened[],
): Attempt[] {
  const starts = events.filter(({ type }) => type === "preparation_started");
  const attempts: Attempt[] = [];
  starts.forEach((start, index) => {
    const from = time(start.at);
    const to = starts[index + 1] ? time(starts[index + 1]!.at) : Infinity;
    const within = ({ at }: { at: string }) =>
      time(at) >= from && time(at) < to;
    const own = calls.filter(within);
    const happened = events.filter(within);
    const end = (type: string) =>
      happened.find((event) => event.type === type)?.data;
    const finished = finishedSchema.safeParse(end("preparation_finished"));
    const failed = failedSchema.safeParse(end("preparation_failed"));
    const used = happened
      .filter(({ type }) => type === "answer_reused")
      .flatMap(({ data }) => reusedSchema.safeParse(data).data ?? []);
    // Before calls were noted with their answers, only the lists were kept
    // from one finished preparation to the next.
    const isUnknown =
      used.some(({ call }) => call === null) ||
      (own.length > 0 &&
        ![...own, ...used].some(({ task }) => task === "outline"));
    const before = attempts.at(-1);
    const lists = new Set(
      calls
        .filter(({ task, failure }) => task === "outline" && failure === null)
        .map(({ id }) => id),
    );
    attempts.push({
      number: index + 1,
      startedAt: start.at,
      until: starts[index + 1]?.at ?? null,
      outcome: finished.success
        ? "ready"
        : failed.success
          ? "failed"
          : "unfinished",
      reason: failed.data?.reason ?? null,
      materials: startedSchema.safeParse(start.data).data?.materials ?? [],
      topics: finished.data?.topics ?? null,
      calls: own.map(({ id }) => id),
      reused: [
        ...new Set([
          ...used.flatMap(({ call }) => call ?? []),
          ...(isUnknown && before
            ? [...before.reused, ...before.calls].filter((id) => lists.has(id))
            : []),
        ]),
      ],
    });
  });
  return attempts;
}

const sum = (numbers: number[]) => numbers.reduce((all, one) => all + one, 0);

/** Where each step stands in the diagram: no two arrows cross. */
const SPOTS = {
  outline: [1, 0],
  number: [2, 0],
  map_part: [1, 1],
  map_join: [2, 1],
  check: [2, 2],
  map_tasks: [3, 2],
  map_gaps: [3, 3],
  save: [2, 3],
} satisfies Record<string, [number, number]>;

const NOT_RECORDED = "done, but the record doesn't hold what came out";

type AiStep = "outline" | "map_part" | "map_join" | "map_tasks" | "map_gaps";

/** One attempt, explained step by step. `calls` are its own and the reused. */
export function preparationStory(
  attempt: Attempt,
  calls: readonly RecordedCall[],
): RunStory {
  const { materials } = attempt;
  const isReused = new Set(attempt.reused);
  const isReady = attempt.outcome === "ready";
  // Of an answer stored without its call we only know the attempt before, so
  // it may be of a Material that was removed since.
  const allLists = answered(calls, "outline", listSchema).filter(
    ({ call }) =>
      !isReused.has(call.id) ||
      materials.length === 0 ||
      materials.includes(pagesSent(call).document),
  );
  /** Whether what some lists held was cleared from the record since. */
  const isCleared = calls.some(
    ({ id, task, sent }) =>
      task === "outline" && sent === "" && isReused.has(id),
  );
  // A block of pages that was listed again counts once, with its last answer.
  const lists = [
    ...new Map(
      allLists
        .toSorted(
          (a, b) =>
            Number(isReused.has(b.call.id)) - Number(isReused.has(a.call.id)),
        )
        .map((list) => {
          const { document, from } = pagesSent(list.call);
          return [`${document} ${from}`, list] as const;
        }),
    ).values(),
  ];
  const parts = answered(calls, "map_part", partSchema);
  const join = answered(calls, "map_join", joinSchema).at(-1);
  const placed = answered(calls, "map_tasks", tasksSchema);
  const gaps = answered(calls, "map_gaps", gapsSchema);

  const sections = lists.flatMap(({ answer }) => answer.sections);
  const ofKind = (kind: string) =>
    sections.filter((section) => section.kind === kind).length;
  const taskCount = sum(lists.map(({ answer }) => answer.tasks.length));
  const facts = sum(lists.map(({ answer }) => answer.facts.length));
  const drafts = sum(parts.map(({ answer }) => answer.topics.length));
  const checked = placed[0] ? topicLines(placed[0].call).length : null;
  const homeless = placed
    .flatMap(({ answer }) => answer.questions)
    .filter(({ main }) => main === "none").length;

  const about = (call: RecordedCall): string => {
    if (call.sent === "") return "no longer in the record";
    if (call.task === "outline") {
      const { document, from, to } = pagesSent(call);
      return `${document}, ${from === to ? `p. ${from}` : `p. ${from}–${to}`}`;
    }
    const entries = entriesSent(call, materials);
    if (call.task === "map_part") {
      const pages = [...Map.groupBy(entries, ({ material }) => material)].map(
        ([material, own]) =>
          `${material}, ${pagesText(
            own.flatMap(({ from, to }) =>
              Array.from({ length: to - from + 1 }, (_, at) => from + at),
            ),
          )}`,
      );
      return pages.join("; ") || "tasks and solutions, as there is no lecture";
    }
    if (call.task === "map_join") {
      return counted(topicLines(call).length, "draft topic");
    }
    if (call.task === "map_tasks") {
      const from = [...new Set(entries.map(({ material }) => material))];
      return `${counted(entries.length, "task or solution", "tasks and solutions")} from ${from.join(", ")}`;
    }
    return "what has no place yet";
  };
  const gave = (call: RecordedCall): string => {
    if (call.sent === "") return "no longer in the record";
    const list = listSchema.safeParse(call.answer);
    if (call.task === "outline" && list.success) {
      return `${counted(list.data.sections.length, "section")}, ${counted(list.data.tasks.length, "task")}, ${counted(list.data.facts.length, "fact")}`;
    }
    const part = partSchema.safeParse(call.answer);
    if (call.task === "map_part" && part.success) {
      return counted(part.data.topics.length, "draft topic");
    }
    const joined = joinSchema.safeParse(call.answer);
    if (call.task === "map_join" && joined.success) {
      return counted(joined.data.order.length, "topic");
    }
    const found = tasksSchema.safeParse(call.answer);
    if (call.task === "map_tasks" && found.success) {
      const none = found.data.questions.filter(({ main }) => main === "none");
      return `${counted(found.data.questions.length, "question or solution", "questions and solutions")}, ${none.length} without a topic`;
    }
    const filled = gapsSchema.safeParse(call.answer);
    if (call.task === "map_gaps" && filled.success) {
      return `${counted(filled.data.places.length, "place")}, ${counted(filled.data.topics.length, "new topic")}`;
    }
    return "nothing usable";
  };

  const position = (call: RecordedCall) => {
    if (call.task === "outline") {
      const { document, from } = pagesSent(call);
      return materials.indexOf(document) * 10_000 + from;
    }
    const first = entriesSent(call, materials)[0];
    return first && call.task === "map_part" ? Number(first.id.slice(1)) : 0;
  };
  const usedLists = new Set(lists.map(({ call }) => call.id));
  const callsOf = (task: AiStep): StoryCall[] =>
    calls
      .filter((call) => call.task === task)
      .filter(
        ({ id, sent }) =>
          !isReused.has(id) ||
          task !== "outline" ||
          usedLists.has(id) ||
          sent === "",
      )
      .toSorted((a, b) => position(a) - position(b))
      .map((call) => ({
        id: call.id,
        about: about(call),
        gave: gave(call),
        reused: isReused.has(call.id),
      }));
  const ai = (task: AiStep, result: string | null) => ({
    ...TUTORING_TASK_TEXTS[task],
    id: task,
    at: SPOTS[task] as [number, number],
    by: "ai" as const,
    gave: result,
    calls: callsOf(task),
  });
  const code = (
    id: keyof typeof PREPARATION_CODE_TEXTS,
    result: string | null,
  ) => ({
    ...PREPARATION_CODE_TEXTS[id],
    id,
    at: SPOTS[id] as [number, number],
    by: "code" as const,
    gave: result,
    calls: [],
  });
  /** What a step gave; a finished attempt did it even if no call tells. */
  const known = (isKnown: boolean, result: () => string) =>
    isKnown ? result() : isReady ? NOT_RECORDED : null;
  const some = <T>(list: readonly T[], result: string) =>
    known(list.length > 0, () => result);
  const topics = attempt.topics;
  const hasLists = lists.length > 0 && !isCleared;
  const lecture = hasLists
    ? counted(ofKind("lecture"), "lecture section")
    : "lecture sections";
  const tasks = hasLists
    ? `${counted(taskCount, "task")} and ${counted(ofKind("solution"), "solution")}`
    : "tasks and solutions";
  const information = hasLists
    ? counted(ofKind("information"), "information section")
    : "information sections";

  return {
    about:
      "A preparation turns the materials of a course into a list of topics to learn. It never changes the materials. It first writes a list of what they hold and then works only with that list.",
    steps: [
      ai(
        "outline",
        known(
          hasLists,
          () =>
            `${lecture}, ${tasks}, ${information}, ${counted(facts, "fact")}`,
        ),
      ),
      code(
        "number",
        known(
          hasLists && parts.length > 0,
          () =>
            `${counted(sections.length, "section")} and ${counted(taskCount, "task")} in one list`,
        ),
      ),
      ai("map_part", some(parts, counted(drafts, "draft topic"))),
      ai(
        "map_join",
        known(join !== undefined, () =>
          counted(join!.answer.order.length, "topic"),
        ),
      ),
      code(
        "check",
        known(checked !== null, () => counted(checked!, "topic")),
      ),
      ai(
        "map_tasks",
        hasLists && taskCount + ofKind("solution") === 0 && isReady
          ? "no tasks, so no call"
          : some(placed, `${counted(homeless, "question")} without a topic`),
      ),
      ai(
        "map_gaps",
        gaps.length > 0
          ? counted(
              sum(gaps.map(({ answer }) => answer.topics.length)),
              "new topic",
            )
          : null,
      ),
      code("save", topics === null ? null : counted(topics, "topic")),
    ],
    places: [
      {
        id: "pages",
        at: [0, 0],
        kind: "source",
        title: `Text of ${counted(materials.length, "material")}`,
      },
      {
        id: "nowhere",
        at: [3, 0],
        kind: "dropped",
        title: "Not used for the topics",
      },
      {
        id: "map",
        at: [1, 3],
        kind: "stored",
        title: "Stored map of topics (toc.md)",
      },
    ],
    flows: [
      { from: "pages", to: "outline", what: `blocks of pages` },
      { from: "outline", to: "number", what: "sections, tasks and facts" },
      { from: "number", to: "map_part", what: lecture },
      { from: "number", to: "map_join", what: "facts about the exam" },
      { from: "number", to: "map_tasks", what: tasks },
      { from: "number", to: "nowhere", what: information },
      {
        from: "map_part",
        to: "map_join",
        what:
          parts.length > 0 ? counted(drafts, "draft topic") : "draft topics",
      },
      {
        from: "map_join",
        to: "check",
        what: join ? counted(join.answer.order.length, "topic") : "topics",
      },
      {
        from: "check",
        to: "map_tasks",
        what: checked === null ? "topics" : counted(checked, "topic"),
      },
      {
        from: "map_tasks",
        to: "map_gaps",
        what:
          placed.length > 0
            ? `${counted(homeless, "question")} without a topic`
            : "questions without a topic",
      },
      { from: "map_gaps", to: "save", what: "all topics with their tasks" },
      {
        from: "save",
        to: "map",
        what: topics === null ? "topics" : counted(topics, "topic"),
      },
    ],
  };
}

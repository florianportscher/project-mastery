import { z } from "zod";
import {
  cutTopicsSchema,
  foundPartsSchema,
  gradeExercisesSchema,
  groupExercisesSchema,
  joinPartsSchema,
  listTasksSchema,
  matchSolutionsSchema,
  placeQuestionsSchema,
  PREPARATION_TASKS,
  sentAbout,
  type PreparationTask,
} from "@/features/tutoring/domain/preparation-calls";
import {
  PREPARATION_CODE_TEXTS,
  TUTORING_TASK_TEXTS,
} from "@/features/tutoring/domain/task-texts";
import type { RecordedCall } from "@/lib/ai/recorded-call";
import { counted, type RunStory } from "@/lib/run-story";

/**
 * What a preparation did, read from its record alone: its events, and what
 * its AI calls were sent and answered.
 */

type Moment = { id: string; at: string };
type Happened = { type: string; data: unknown; at: string };

/** One preparation of a Course; all of them share the Course's run id. */
export type Attempt = {
  /** 1 for the first. */
  number: number;
  startedAt: string;
  /**
   * What belongs to it: from the end of the one before, since the work on a
   * Material begins before the preparation does, to its own end. Null for no
   * limit.
   */
  from: string | null;
  until: string | null;
  outcome: "ready" | "failed" | "unfinished";
  /** Why it failed. */
  reason: string | null;
  materials: string[];
  /** Of an update the Materials that were new; null for a first preparation. */
  added: string[] | null;
  /** What the Student wanted changed, when it was only for that. */
  wish: string | null;
  /** Topics in the finished map. */
  topics: number | null;
  /** Ids of its own calls, in the order they were made. */
  calls: string[];
  /** Calls of earlier attempts whose stored answers it used again. */
  reused: string[];
};

const startedSchema = z.object({
  materials: z.array(z.string()),
  added: z.array(z.string()).optional(),
  wish: z.string().optional(),
});
const finishedSchema = z.object({ topics: z.number() });
const failedSchema = z.object({ reason: z.string() });
const reusedSchema = z.object({ call: z.string() });

const time = (at: string) => new Date(at).getTime();

/** Whether something happened in the time of an attempt. */
export const isWithin = (
  { from, until }: Pick<Attempt, "from" | "until">,
  { at }: { at: string },
) =>
  (from === null || time(at) >= time(from)) &&
  (until === null || time(at) < time(until));

/** The preparations of a Course, the first one first. */
export function attemptsOf(
  calls: readonly Moment[],
  events: readonly Happened[],
): Attempt[] {
  const starts = events.filter(({ type }) => type === "preparation_started");
  /** Where the attempt after this one begins. */
  const borders = starts.slice(0, -1).map((start, index) => {
    const next = starts[index + 1]!.at;
    const end = events.findLast(
      ({ type, at }) =>
        ["preparation_finished", "preparation_failed"].includes(type) &&
        time(at) >= time(start.at) &&
        time(at) < time(next),
    );
    // A moment later, so that the end itself still belongs to its attempt.
    return end ? new Date(time(end.at) + 1).toISOString() : next;
  });
  return starts.map((start, index) => {
    const span = {
      from: borders[index - 1] ?? null,
      until: borders[index] ?? null,
    };
    const own = calls.filter((call) => isWithin(span, call));
    const happened = events.filter((event) => isWithin(span, event));
    const end = (type: string) =>
      happened.find((event) => event.type === type)?.data;
    const finished = finishedSchema.safeParse(end("preparation_finished"));
    const failed = failedSchema.safeParse(end("preparation_failed"));
    const started = startedSchema.safeParse(start.data).data;
    const ownIds = own.map(({ id }) => id);
    const used = happened
      .filter(({ type }) => type === "answer_reused")
      .flatMap(({ data }) => reusedSchema.safeParse(data).data?.call ?? []);
    return {
      number: index + 1,
      startedAt: start.at,
      ...span,
      outcome: finished.success
        ? "ready"
        : failed.success
          ? "failed"
          : "unfinished",
      reason: failed.data?.reason ?? null,
      materials: started?.materials ?? [],
      added: started?.added ?? null,
      wish: started?.wish ?? null,
      topics: finished.data?.topics ?? null,
      calls: ownIds,
      reused: [...new Set(used)].filter((id) => !ownIds.includes(id)),
    };
  });
}

/** Where each step stands in the diagram: no arrow crosses or goes up. */
const SPOTS = {
  find_parts: [1, 0],
  cut_topics: [2, 0],
  check: [3, 0],
  list_tasks: [1, 1],
  join_parts: [3, 1],
  place_questions: [3, 2],
  group_exercises: [1, 2],
  grade_exercises: [2, 2],
  match_solutions: [0, 2],
  save: [2, 3],
} satisfies Record<string, [number, number]>;

const NOT_RECORDED = "done, but the record doesn't hold what came out";

const KINDS = [
  ["teaching", "lecture", "lectures"],
  ["exercises", "exercise sheet", "exercise sheets"],
  ["exam", "old exam", "old exams"],
  ["solutions", "document of solutions", "documents of solutions"],
  ["other", "other part", "other parts"],
] as const;

type Of<Schema extends z.ZodType> = z.infer<Schema>;

/** What an answer holds, in a few words. */
const partsText = (found: Array<Of<typeof foundPartsSchema>>) => {
  const all = found.flatMap(({ parts }) => parts);
  return (
    KINDS.flatMap(([kind, one, many]) => {
      const count = all.filter((part) => part.kind === kind).length;
      return count > 0 ? [counted(count, one, many)] : [];
    }).join(", ") || "no parts"
  );
};
const topicCount = (cuts: Array<Of<typeof cutTopicsSchema>>) =>
  counted(cuts.flatMap(({ topics }) => topics).length, "topic");
const questionCount = (lists: Array<Of<typeof listTasksSchema>>) =>
  counted(
    lists
      .flatMap(({ tasks }) => tasks)
      .reduce((sum, { questions }) => sum + Math.max(1, questions.length), 0),
    "question",
  );
const joinText = ([join]: Array<Omit<Of<typeof joinPartsSchema>, "needs">>) =>
  [
    `${counted(join!.order.length, "lecture")} in order`,
    `${counted(join!.same.length, "topic")} taught twice`,
    `${counted(join!.announced.length, "lecture")} announced`,
  ].join(", ");
const placedText = (answers: Array<Of<typeof placeQuestionsSchema>>) => {
  const placed = answers.flatMap((answer) => answer.placed);
  const without = placed.filter(({ topic }) => topic === null).length;
  return `${counted(placed.length, "question")}, ${without} without a topic`;
};
const solvedText = (answers: Array<Of<typeof matchSolutionsSchema>>) => {
  const solves = answers.flatMap((answer) => answer.solves);
  const without = solves.filter(({ question }) => question === null).length;
  return `${counted(solves.length, "solution")}, ${without} without a question`;
};

const groupedText = (answers: Array<Of<typeof groupExercisesSchema>>) =>
  `${counted(answers.flatMap(({ sorted }) => sorted).length, "exercise")}, ${counted(answers.flatMap(({ groups }) => groups).length, "new group")}`;

const gradedText = (answers: Array<Of<typeof gradeExercisesSchema>>) => {
  const graded = answers.flatMap((answer) => answer.graded);
  const count = (weight: string) =>
    graded.filter(({ counts }) => counts === weight).length;
  return `${counted(graded.length, "exercise")}: ${count("full")} count fully, ${count("little")} a little, ${count("none")} not at all`;
};

/** The answers of some calls with the form they should have. */
const read = <Schema extends z.ZodType>(
  schema: Schema,
  text: (answers: Array<Of<Schema>>) => string,
) => ({
  text(calls: readonly RecordedCall[]): string | null {
    const answers = calls.flatMap(({ answer }) => {
      const parsed = schema.safeParse(answer);
      return parsed.success ? [parsed.data] : [];
    });
    return answers.length > 0 ? text(answers) : null;
  },
});

const ANSWERS: Record<
  PreparationTask,
  { text: (calls: readonly RecordedCall[]) => string | null }
> = {
  find_parts: read(foundPartsSchema, partsText),
  cut_topics: read(cutTopicsSchema, topicCount),
  list_tasks: read(listTasksSchema, questionCount),
  // An older run was not asked what builds on what, or for numbers alone.
  join_parts: read(joinPartsSchema.omit({ needs: true }), joinText),
  place_questions: read(placeQuestionsSchema, placedText),
  group_exercises: read(groupExercisesSchema, groupedText),
  grade_exercises: read(gradeExercisesSchema, gradedText),
  match_solutions: read(matchSolutionsSchema, solvedText),
};

/** Why a finished preparation made no call of a task. */
const NO_CALL: Partial<Record<PreparationTask, string>> = {
  list_tasks: "no exam and no exercises, so no call",
  join_parts: "one lecture without a printed plan, so no call",
  place_questions: "no exam and no sheet, so no call",
  group_exercises: "no exercises outside the old exams, so no call",
  grade_exercises: "no exercises outside the old exams, so no call",
  match_solutions: "no document of solutions, so no call",
};

/** The same of an update, which only looks at what is new. */
const NOTHING_NEW = "nothing new to look at, so no call";

/** What the run was for, in a sentence. */
const purpose = ({ added, wish }: Attempt) =>
  wish !== null
    ? ` This one only changed the topics of one lecture, because the student asked for it: "${wish}"`
    : added !== null
      ? ` This one was an update. ${added.length > 0 ? `New: ${added.join(", ")}.` : "No file was new."} Everything else stayed as the stored map knew it, with its ids.`
      : "";

/**
 * One attempt, explained step by step. `calls` are its own and the reused.
 * Null for one of an earlier version of the app, which took other steps.
 */
export function preparationStory(
  attempt: Attempt,
  calls: readonly RecordedCall[],
): RunStory | null {
  const isKnown = ({ task }: RecordedCall) =>
    PREPARATION_TASKS.some((known) => known === task);
  if (!calls.every(isKnown)) return null;
  const { materials } = attempt;
  const looked = attempt.added ?? materials;
  const isReady = attempt.outcome === "ready";
  const isReused = new Set(attempt.reused);

  const position = (call: RecordedCall) =>
    materials.findIndex((name) => sentAbout(call).startsWith(name));
  const callsOf = (task: PreparationTask) =>
    calls
      .filter((call) => call.task === task)
      .toSorted((a, b) => position(a) - position(b));
  /** What a task gave; of a question asked twice only the last answer. */
  const answered = (task: PreparationTask) =>
    ANSWERS[task].text([
      ...new Map(callsOf(task).map((call) => [call.sent, call])).values(),
    ]);
  const gave = (task: PreparationTask, own: readonly RecordedCall[]) =>
    answered(task) ??
    (isReady
      ? (own.length === 0 &&
          (attempt.added === null ? NO_CALL[task] : NOTHING_NEW)) ||
        NOT_RECORDED
      : null);
  const ai = (task: PreparationTask) => {
    const own = callsOf(task);
    return {
      ...TUTORING_TASK_TEXTS[task],
      id: task,
      at: SPOTS[task] as [number, number],
      by: "ai" as const,
      gave: gave(task, own),
      calls: own.map((call) => ({
        id: call.id,
        about: call.sent === "" ? "no longer in the record" : sentAbout(call),
        gave:
          call.sent === ""
            ? "no longer in the record"
            : (ANSWERS[task].text([call]) ?? "nothing usable"),
        reused: isReused.has(call.id),
      })),
    };
  };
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
  const came = (task: PreparationTask, before: string) =>
    answered(task) ?? before;
  const topics =
    attempt.topics === null ? null : counted(attempt.topics, "topic");

  return {
    about: `A preparation turns the materials of a course into a list of topics to learn. It never changes the materials and doesn't retell them: a topic points to its passages. It first looks at each file by itself, as soon as that is read, and then takes a small step over all of them.${purpose(attempt)}`,
    steps: [
      ai("find_parts"),
      ai("cut_topics"),
      ai("list_tasks"),
      code("check", answered("cut_topics")),
      ai("join_parts"),
      ai("place_questions"),
      ai("group_exercises"),
      ai("grade_exercises"),
      ai("match_solutions"),
      code("save", topics),
    ],
    places: [
      {
        id: "pages",
        at: [0, 0],
        kind: "source",
        title:
          attempt.wish === null
            ? `Text of ${counted(looked.length, attempt.added ? "new material" : "material")}`
            : "Text of the lecture",
      },
      {
        id: "map",
        at: [3, 3],
        kind: "stored",
        title: "Stored map of the course (map.json)",
      },
    ],
    flows: [
      { from: "pages", to: "find_parts", what: "each file" },
      { from: "find_parts", to: "cut_topics", what: "each lecture" },
      { from: "find_parts", to: "list_tasks", what: "exams and sheets" },
      { from: "cut_topics", to: "check", what: came("cut_topics", "topics") },
      { from: "check", to: "join_parts", what: "topics, one line each" },
      { from: "join_parts", to: "place_questions", what: "topics in order" },
      {
        from: "list_tasks",
        to: "place_questions",
        what: came("list_tasks", "questions"),
      },
      { from: "list_tasks", to: "match_solutions", what: "questions" },
      { from: "place_questions", to: "save", what: "the topic of each" },
      { from: "list_tasks", to: "group_exercises", what: "exercises" },
      { from: "group_exercises", to: "save", what: "the group of each" },
      { from: "list_tasks", to: "grade_exercises", what: "exercises" },
      { from: "grade_exercises", to: "save", what: "what each counts" },
      { from: "match_solutions", to: "save", what: "its solution" },
      { from: "save", to: "map", what: topics ?? "topics" },
    ],
  };
}

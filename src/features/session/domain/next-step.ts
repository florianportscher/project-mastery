import {
  chapterKcs,
  knowledgeFrom,
  quickQuestionKcs,
  type ChapterKcsInput,
} from "@/features/chapters";
import {
  groupChapterKcs,
  mixDueKcs,
  stateOf,
  untestedDue,
  type KcState,
  type PlanInput,
  type Verdict,
} from "@/features/plan";

/**
 * What comes next in a session, calculated from what is stored on
 * every read: quick questions, up to five tasks from earlier days, the
 * chapter, its tasks, the end. On a later day the tasks due by then come
 * first. Nothing about the position is stored.
 */

/** A session brings at most this many tasks from earlier days a day. */
export const EARLIER_TASKS = 5;
/** A chapter's tasks are at most this many. */
export const CHAPTER_TASKS = 4;

/** A quick question of the session. */
type QuickFact = {
  id: string;
  kcIds: readonly string[];
  /** ISO time, which orders the rounds. */
  createdAt: string;
  answered: boolean;
  right: boolean;
};

/** A task of the session other than a quick question. */
export type TaskFact = {
  id: string;
  kind: "exercise" | "new" | "short" | "own";
  /** Brought from earlier days. */
  earlier: boolean;
  kcIds: readonly string[];
  createdAt: string;
  /** The Student opened an answer to it: wrote, sent a photo or asked for help. */
  begun: boolean;
  /** Its steps are prepared: an own task is stored before them. */
  ready: boolean;
  /** The day its answer got its verdicts; null while it has none. */
  settledOn: string | null;
  /** The verdict of each KC that counts. */
  verdicts: Readonly<Record<string, Verdict>>;
};

/** What is known about the Course beyond the session. */
export type CourseFacts = Pick<
  PlanInput,
  "kcs" | "prerequisites" | "exercises"
> & {
  /** The plan's order, each KC with its Priority and whether it is learned. */
  entries: ReadonlyArray<{ kcId: string; priority: number; learned: boolean }>;
  states: ReadonlyMap<string, KcState>;
  /** The chapter each KC is taught in. */
  chapterOf: ReadonlyMap<string, string>;
  /** The day each KC's chapter was read, for the KCs of a read chapter. */
  readOn: ReadonlyMap<string, string>;
  /** KCs with a verdict on the day asked about. */
  judgedToday: ReadonlySet<string>;
};

export type SessionFacts = {
  /** The Student's local day, YYYY-MM-DD. */
  today: string;
  session: {
    startedOn: string;
    finished: boolean;
    /** What the Student said instead of answering the last quick questions. */
    selfRating: "new" | "seen" | "can_do" | null;
    /** The Student pressed on from the chapter to its tasks. */
    chapterRead: boolean;
  };
  quick: readonly QuickFact[];
  chapter: { id: string; kcIds: readonly string[] } | null;
  tasks: readonly TaskFact[];
  course: CourseFacts;
  /** The Course's last preparation. */
  preparation: Preparation;
};

/**
 * The Course's last preparation. `need`: what it prepares, or what it
 * failed on; null when unknown, as after a workflow that could not start.
 */
export type Preparation = {
  status: "idle" | "preparing" | "failed";
  need: Need | null;
};

export type Step =
  | { kind: "quick"; taskIds: string[] }
  /** `passage`: the chapter of a KC that comes back for another look. */
  | { kind: "task"; taskId: string; passage: string | null }
  | { kind: "chapter"; chapterId: string }
  | { kind: "preparing"; what: "quick" | "tasks" | "chapter" }
  /** The preparation failed on what this step waits for: the page offers Try again. */
  | { kind: "failed" }
  | { kind: "end" };

/** What the preparation has to make for the next steps. */
export type Need =
  | { kind: "quick"; next: string[]; basics: string[] }
  | { kind: "chapter"; kcIds: string[] }
  | {
      kind: "tasks";
      groups: string[][];
      earlier: boolean;
      /** The KCs whose group of one is a short question on the spot that needed help. */
      short?: string[];
    }
  /** The steps and solution of an own task, which was stored as sent. */
  | { kind: "own"; taskId: string };

/** The step, and the needs: the first is what a preparing step waits for. */
export type NextStep = { step: Step; needs: Need[] };

/**
 * Whether two needs are the same thing to prepare, whatever their KCs: the
 * groups of tasks are calculated, so they can change between two reads.
 */
function sameNeed(a: Need, b: Need): boolean {
  if (a.kind === "own" && b.kind === "own") return a.taskId === b.taskId;
  if (a.kind === "tasks" && b.kind === "tasks") return a.earlier === b.earlier;
  return a.kind === b.kind;
}

const settled = (task: TaskFact) => task.settledOn !== null;
const byCreation = <T extends { createdAt: string }>(items: readonly T[]) =>
  items.toSorted((a, b) => a.createdAt.localeCompare(b.createdAt));

/**
 * The next step of a session, and what has to be prepared for the steps
 * ahead. A failed preparation is the step only when it failed on what the
 * step waits for; one that failed on a later step's need is tried again.
 */
export function nextStep(facts: SessionFacts): NextStep {
  if (facts.session.finished) return { step: { kind: "end" }, needs: [] };
  const earlier = earlierPart(facts);
  const learn = learnPart(facts);
  const ownTasks = byCreation(facts.tasks).filter(
    (task) => task.kind === "own" && !settled(task),
  );
  const result = (step: Step, needs: Need[]): NextStep => {
    const { status, need } = facts.preparation;
    const failedHere =
      step.kind === "preparing" &&
      status === "failed" &&
      (need === null || (needs[0] !== undefined && sameNeed(need, needs[0])));
    return { step: failedHere ? { kind: "failed" } : step, needs };
  };

  // An own task opens once its steps are prepared: judging needs them.
  const own = ownTasks[0];
  if (own) {
    const step: Step = own.ready
      ? { kind: "task", taskId: own.id, passage: null }
      : { kind: "preparing", what: "tasks" };
    return result(step, [
      ...ownTasks.flatMap((task): Need[] =>
        task.ready ? [] : [{ kind: "own", taskId: task.id }],
      ),
      ...learn.needs,
      ...earlier.needs,
    ]);
  }
  const laterDay = facts.session.startedOn < facts.today;
  const quickFirst =
    !laterDay &&
    (learn.step?.kind === "quick" ||
      (learn.step?.kind === "preparing" && learn.step.what === "quick"));
  const [first, second] = quickFirst ? [learn, earlier] : [earlier, learn];
  // The needs of the part whose step it is come first.
  const [part, other] =
    first.step || !second.step ? [first, second] : [second, first];
  return result(part.step ?? { kind: "end" }, [...part.needs, ...other.needs]);
}

type Part = { step: Step | null; needs: Need[] };

/**
 * The tasks from earlier days, at most five a day: first one short question
 * for each KC that needed help, then what is due today, what has a chapter
 * and went wrong, and what a chapter taught but no task tested (from the
 * day after it was read), mixed. A KC judged today, or one this session
 * teaches, waits. A task prepared ahead waits for its day.
 */
function earlierPart(facts: SessionFacts): Part {
  const { course, today } = facts;
  const teaching = new Set(facts.chapter?.kcIds ?? []);
  const untested = untestedDue(course.states, course.readOn);
  const waits = (kcId: string) =>
    course.judgedToday.has(kcId) ||
    teaching.has(kcId) ||
    stateOf(course.states, kcId).untestable;
  const short = (kcId: string) =>
    !waits(kcId) && stateOf(course.states, kcId).followUp === "short";
  // Due today whatever its date.
  const alsoDue = (kcId: string) =>
    (stateOf(course.states, kcId).followUp === "again" &&
      course.chapterOf.has(kcId)) ||
    (untested.get(kcId) ?? "9999-12-31") <= today;
  const dueToday = (kcId: string) => {
    const { due } = stateOf(course.states, kcId);
    return (
      !waits(kcId) &&
      ((due !== null && due <= today) || short(kcId) || alsoDue(kcId))
    );
  };
  const tasks = byCreation(facts.tasks).filter((task) => task.earlier);
  const open = tasks.filter(
    (task) => !settled(task) && task.kcIds.some(dueToday),
  );
  const doneToday = tasks.filter((task) => task.settledOn === today).length;
  const room = Math.max(0, EARLIER_TASKS - doneToday - open.length);

  const covered = new Set(open.flatMap((task) => task.kcIds));
  const kcIds = course.entries.map((entry) => entry.kcId);
  const shortKcs = kcIds.filter(short);
  const mixed = mixDueKcs({
    ...course,
    today,
    order: course.entries.filter(
      (entry) => !waits(entry.kcId) && !short(entry.kcId),
    ),
    alsoDue: new Set(kcIds.filter(alsoDue)),
  });
  const groups = [...shortKcs.map((id) => [id]), ...mixed]
    .map((group) => group.filter((id) => !covered.has(id)))
    .filter((group) => group.length > 0)
    .slice(0, room);
  const shortGroups = groups.flatMap((group) =>
    group.length === 1 && shortKcs.includes(group[0]!) ? group : [],
  );
  const needs: Need[] =
    groups.length > 0
      ? [
          {
            kind: "tasks",
            groups,
            earlier: true,
            ...(shortGroups.length > 0 && { short: shortGroups }),
          },
        ]
      : [];

  const first = open[0];
  if (first) {
    const passage =
      first.kcIds.flatMap((id) => course.chapterOf.get(id) ?? [])[0] ?? null;
    return { step: { kind: "task", taskId: first.id, passage }, needs };
  }
  if (groups.length > 0)
    return { step: { kind: "preparing", what: "tasks" }, needs };
  return { step: null, needs };
}

/** The KCs a session teaches: quick questions, then a chapter or a task. */
function learnPart(facts: SessionFacts): Part {
  return facts.chapter
    ? chapterPart(facts, facts.chapter)
    : beforeChapter(facts);
}

/**
 * The chapter, then its tasks until every KC of it has a verdict other
 * than open, at most four of one or two KCs that belong together; what
 * doesn't fit comes back on a later day as untested. The chapter stays the
 * step until the Student presses on or begins one of its tasks.
 */
function chapterPart(
  facts: SessionFacts,
  chapter: NonNullable<SessionFacts["chapter"]>,
): Part {
  const teaching = new Set(chapter.kcIds);
  const tasks = byCreation(facts.tasks).filter(
    (task) =>
      !task.earlier &&
      task.kind !== "own" &&
      task.kcIds.some((id) => teaching.has(id)),
  );
  const judged = (kcId: string) =>
    tasks.some((task) => {
      const verdict = task.verdicts[kcId];
      return settled(task) && verdict !== undefined && verdict !== "open";
    });
  const open = tasks.filter((task) => !settled(task));
  const covered = new Set(open.flatMap((task) => task.kcIds));
  const missing = chapter.kcIds.filter((id) => !judged(id) && !covered.has(id));
  const groups = groupChapterKcs(
    facts.course,
    missing,
    CHAPTER_TASKS - tasks.length,
  );
  const needs: Need[] =
    groups.length > 0 ? [{ kind: "tasks", groups, earlier: false }] : [];

  if (!facts.session.chapterRead && !tasks.some((task) => task.begun))
    return { step: { kind: "chapter", chapterId: chapter.id }, needs };
  const first = open[0];
  if (first)
    return { step: { kind: "task", taskId: first.id, passage: null }, needs };
  if (groups.length > 0)
    return { step: { kind: "preparing", what: "tasks" }, needs };
  return { step: null, needs };
}

/**
 * Before a chapter: the quick questions about the next KCs, then the
 * chapter they shape. Who can do them all gets one task instead; right,
 * the session moves on to the KCs after them with new quick questions;
 * otherwise a chapter follows as if nothing special were known.
 */
function beforeChapter(facts: SessionFacts): Part {
  const input = chapterKcsInput(facts.course);
  const { next, basics } = quickQuestionKcs(input);
  const instead = byCreation(facts.tasks).filter(
    (task) => !task.earlier && task.kind !== "own",
  );
  const last = instead.at(-1);
  if (last && !settled(last))
    return {
      step: { kind: "task", taskId: last.id, passage: null },
      needs: [],
    };
  if (next.length === 0) return { step: null, needs: [] };
  const wentWrong =
    last !== undefined &&
    last.kcIds.some((id) => {
      const verdict = last.verdicts[id];
      return verdict !== "right" && verdict !== "slip";
    });
  const chapter = (kcIds: string[]): Part => ({
    step: { kind: "preparing", what: "chapter" },
    needs: [{ kind: "chapter", kcIds }],
  });
  if (wentWrong) return chapter(chapterKcs(input, { kind: "nothing-special" }));

  // The quick questions asked since the last task instead of a chapter.
  const round = byCreation(facts.quick).filter(
    (q) => !last || q.createdAt > last.createdAt,
  );
  if (round.length === 0)
    return {
      step: { kind: "preparing", what: "quick" },
      needs: [{ kind: "quick", next, basics }],
    };
  const unanswered = round.filter((q) => !q.answered);
  if (unanswered.length > 0)
    return {
      step: { kind: "quick", taskIds: unanswered.map((q) => q.id) },
      needs: [],
    };

  const knowledge = knowledgeFrom({
    rating: facts.session.selfRating,
    next,
    answers: round.map((q) => ({ kcIds: q.kcIds, right: q.right })),
  });
  if (knowledge.kind !== "can-do") return chapter(chapterKcs(input, knowledge));
  return {
    step: { kind: "preparing", what: "tasks" },
    needs: [
      {
        kind: "tasks",
        groups: [chapterKcs(input, { kind: "nothing-special" })],
        earlier: false,
      },
    ],
  };
}

/** What the choice of a chapter's KCs reads, from the Course's facts. */
function chapterKcsInput(course: CourseFacts): ChapterKcsInput {
  const topics = new Map<string, string[]>();
  for (const kc of course.kcs)
    for (const topicId of kc.topicIds)
      topics.set(topicId, [...(topics.get(topicId) ?? []), kc.id]);
  return {
    order: course.entries.filter((e) => !e.learned).map((e) => e.kcId),
    taught: new Set(course.chapterOf.keys()),
    topics: [...topics.values()],
    exercises: course.exercises.map((exercise) => exercise.kcIds),
    prerequisites: course.prerequisites,
  };
}

/** Where a task stands among its part of the session. */
export type TaskProgress = {
  /** The task's place, from 1. */
  index: number;
  /** Never below `index`: the groups still to be prepared can change it. */
  total: number;
  /** Nothing follows once this task is settled. */
  last: boolean;
};

/**
 * "Task 2 of 4": the tasks of the part the task belongs to (earlier days,
 * or this chapter) plus the groups still to be prepared for it. Null for a
 * task the Student brought themselves, which has no part.
 */
export function taskProgress(
  facts: SessionFacts,
  taskId: string,
): TaskProgress | null {
  const task = facts.tasks.find((t) => t.id === taskId);
  if (!task || task.kind === "own") return null;
  const part = byCreation(
    facts.tasks.filter((t) => t.kind !== "own" && t.earlier === task.earlier),
  );
  const next = nextStep(facts);
  const ahead = next.needs.reduce(
    (sum, need) =>
      need.kind === "tasks" && need.earlier === task.earlier
        ? sum + need.groups.length
        : sum,
    0,
  );
  const index = part.findIndex((t) => t.id === taskId) + 1;
  return {
    index,
    total: Math.max(index, part.length + ahead),
    last: next.step.kind === "end",
  };
}

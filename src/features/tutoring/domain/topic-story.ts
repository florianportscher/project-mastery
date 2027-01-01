import { stepGave, storyCall } from "@/features/tutoring/domain/call-results";
import {
  dataOf,
  momentsOf,
  startOf,
  storyMoments,
  waitedFor,
  type Happened,
  type Moment,
  type TimedCall,
} from "@/features/tutoring/domain/moments";
import {
  OUT,
  OWN_TEXTS,
  PARTS,
  SKIPPED,
  SOURCES,
  tutoringTaskText,
  unknownText,
  WITH_CASE,
  type Part,
} from "@/features/tutoring/domain/topic-texts";
import {
  counted,
  spanText,
  type RunStory,
  type StepText,
  type StoryStep,
} from "@/lib/run-story";

export { tutoringTaskText };

/**
 * How a Student learned one topic, read from the record of its run alone. It
 * tells what is there: any step may be missing, come at another time, or be
 * one that the app no longer has.
 */

/** The steps of each part in order; those with an @ are no AI calls. */
const ORDER: Record<Part, string[]> = {
  first: ["try_task", "solve", "chapter_sources", "@answer", "check_answer"],
  chapter: [
    "chapter_sources",
    "chapter_case",
    "chapter_plan",
    "chapter_write",
    "chapter_reader",
    "chapter_facts",
    "chapter_correct",
    "@save",
    "@read",
  ],
  passage: ["@mark", "chapter_passage", "chapter_facts", "chapter_correct"],
  explain: ["@explain", "check_explanation"],
  new: ["next_task", "solve", "@answer", "check_answer"],
};
/** The AI tasks that have a place in the story. */
export const TOPIC_TASKS = new Set(Object.values(ORDER).flat());

/** A step without its place in the diagram, and its name in `ORDER`. */
type Found = Omit<StoryStep, "at"> & { step: string };
type Placed = { call: TimedCall; part: Part };

const time = (at: string) => new Date(at).getTime();

/** The part each call belongs to: the same task can serve several. */
function placeCalls(
  events: readonly Happened[],
  calls: readonly TimedCall[],
): Placed[] {
  let tasks: "first" | "new" = "first";
  let chapter: "chapter" | "passage" = "chapter";
  let last: Part = "first";
  const ahead = callsAhead(events, calls);
  return calls
    .toSorted((a, b) => time(a.startedAt) - time(b.startedAt))
    .map((call) => {
      const { task } = call;
      if (ahead.has(call.id)) return { call, part: "first" };
      if (task === "try_task") tasks = "first";
      if (task === "next_task") tasks = "new";
      const answered = events.findLast(
        ({ type, at }) =>
          type === "task_answered" && time(at) <= time(call.startedAt),
      );
      const kind = answered && dataOf(answered).kind;
      if (task === "check_answer" && kind) {
        tasks = kind === "practise" ? "new" : "first";
      }
      const isRepair = task === "chapter_facts" || task === "chapter_correct";
      if (task === "chapter_passage") chapter = "passage";
      else if (task.startsWith("chapter_") && !isRepair) chapter = "chapter";
      if (["try_task", "next_task", "solve", "check_answer"].includes(task)) {
        last = tasks;
      } else if (task === "check_explanation") last = "explain";
      else if (task.startsWith("chapter_")) last = chapter;
      return { call, part: last };
    });
}

/**
 * The calls that chose the passages while the Student got and tried the first
 * task. In runs from before that, the choice came after the verdict, and it
 * still does when the choice made ahead can't be used.
 */
function callsAhead(
  events: readonly Happened[],
  calls: readonly TimedCall[],
): Set<string> {
  const isAhead = (opening: TimedCall) => {
    const start = startOf(events, opening.startedAt);
    if (!start) return false;
    if (start.type === "topic_opened" && dataOf(start).with !== "chapter") {
      return true;
    }
    const inTurn = (task: string) =>
      calls.filter(
        (call) =>
          call.task === task && startOf(events, call.startedAt) === start,
      );
    return (
      inTurn("try_task").length > 0 ||
      // The chapter waits for the verdict, so this is a second try from before.
      inTurn("check_answer").some(
        ({ finishedAt }) =>
          finishedAt === null || time(finishedAt) > time(opening.startedAt),
      )
    );
  };
  const choices = calls.filter(({ task }) => task === "chapter_sources");
  const openings = new Set(
    choices
      .filter((call) => call.opening === call.id && isAhead(call))
      .map(({ id }) => id),
  );
  return new Set(
    choices.filter(({ opening }) => openings.has(opening)).map(({ id }) => id),
  );
}

/** The AI steps of a part; one without a place comes after the call before it. */
function tasksOf(part: Part, placed: readonly Placed[]): string[] {
  const order = [...ORDER[part]];
  let before = -1;
  for (const { call } of placed.filter((each) => each.part === part)) {
    if (!order.includes(call.task)) order.splice(before + 1, 0, call.task);
    before = order.indexOf(call.task);
  }
  return order;
}

const ABOUT =
  "The student learns one topic. They first solve a task. If the answer is right, the topic is finished. If not, the tutor writes a chapter on the topic for them, which also clears up what went wrong. Then they explain the topic from memory, which finishes one that only introduces a field, and solve new tasks, until one is right without help. Every AI call sees only what it is sent, so one that checks doesn't know what the one that wrote was thinking.";

/** Four boxes in a row, and the next row back, so that all arrows are short. */
const spot = (index: number): [number, number] => {
  const row = Math.floor(index / 4);
  return [row % 2 === 0 ? index % 4 : 3 - (index % 4), row];
};

/** Below the start and beside the first task, for what works ahead. */
const AHEAD_SPOT: [number, number] = [0, 1];

/**
 * The same around that spot. The box at `joint` gets an arrow from there, so
 * the row between them stays empty and the next box is below it.
 */
function spotsAround(joint: number | null) {
  const turn = joint === null ? 1 : Math.min(3, Math.max(1, 7 - joint));
  const down = (from: number, to: number, row: number) =>
    Array.from({ length: from - to + 1 }, (_, at): [number, number] => [
      from - at,
      row,
    ]);
  const cells = [spot(0), spot(1), spot(2), spot(3)]
    .concat(down(3, turn, 1))
    .concat(down(turn, 0, 2));
  return (index: number): [number, number] => {
    const cell = cells[index];
    if (cell) return cell;
    const [column, row] = spot(index - cells.length);
    return [column, row + 3];
  };
}

export function topicStory(
  events: readonly Happened[],
  calls: readonly TimedCall[],
): RunStory {
  const placed = placeCalls(events, calls);
  const partOf = new Map(placed.map(({ call, part }) => [call.id, part]));
  const idOf = (part: Part, step: string) => `${part}-${step.replace("@", "")}`;
  const hasCase = calls.some(({ task }) => task === "chapter_case");
  const textOf = (part: Part, task: string): StepText => ({
    ...(tutoringTaskText(task) ?? unknownText(task)),
    ...(task === "chapter_sources" ? SOURCES[part] : {}),
    ...(hasCase ? WITH_CASE[task] : {}),
  });
  const moments = momentsOf(events, calls, ({ id, task }) => {
    const part = partOf.get(id)!;
    return {
      id: idOf(part, task),
      title: textOf(part, task).title,
      isAhead: part === "first" && task === "chapter_sources",
    };
  });
  const own = ownSteps(events, placed, moments);

  const found = (Object.keys(ORDER) as Part[]).flatMap((part) =>
    tasksOf(part, placed).flatMap((step): Found[] => {
      const base = { id: idOf(part, step), part: PARTS[part], step };
      if (step.startsWith("@")) {
        const gave = own(part, step);
        return gave === undefined
          ? []
          : [{ ...OWN_TEXTS[step]!, ...base, gave, calls: [] }];
      }
      const its = placed
        .filter((each) => each.part === part && each.call.task === step)
        .map(({ call }) => call);
      if (its.length === 0) return [];
      return [
        {
          ...textOf(part, step),
          ...base,
          by: "ai" as const,
          gave: stepGave(its),
          calls: its.map(storyCall),
          waited: waitedFor(moments, base.id),
        },
      ];
    }),
  );
  const ahead = found.find(({ id }) => id === "first-chapter_sources");
  const path = found.filter((each) => each !== ahead);
  // A choice of the chapter's own means that the one from before wasn't used.
  const joint =
    ahead && !found.some(({ id }) => id === "chapter-chapter_sources")
      ? path.find(
          ({ part, step }) => part === PARTS.chapter && !step.startsWith("@"),
        )
      : undefined;
  const spotOf = ahead
    ? spotsAround(joint ? path.indexOf(joint) + 1 : null)
    : spot;
  const steps = found.map((each): StoryStep => ({
    ...each,
    at: each === ahead ? AHEAD_SPOT : spotOf(path.indexOf(each) + 1),
  }));
  const ending = events.find((event) => {
    const { kind, verdict, helped, finished } = dataOf(event);
    return (
      event.type === "answer_checked" &&
      // Older runs don't say it.
      (finished ?? (kind !== "explain" && verdict === "correct" && !helped))
    );
  });
  const isFinished = ending !== undefined;
  const ids = ["course", ...path.map(({ id }) => id)];
  if (isFinished) ids.push("finished");
  /** What goes from the box at `index` to the next one. */
  const what = (index: number) => {
    if (index === 0) return "passages, exercises";
    const { id, step, part } = path[index - 1]!;
    const isSkipped =
      step === "@answer" &&
      part === PARTS.first &&
      path[index]?.part !== PARTS.first;
    return isSkipped ? SKIPPED : (OUT[id] ?? OUT[step] ?? "its answer");
  };
  return {
    about: ABOUT,
    steps,
    places: [
      {
        id: "course",
        at: spot(0),
        kind: "source",
        title: "The topic, its pages and the student's plan",
      },
      ...(isFinished
        ? [
            {
              id: "finished",
              at: spotOf(path.length + 1),
              kind: "stored" as const,
              title:
                dataOf(ending).kind === "explain"
                  ? "Topic finished: explained from memory"
                  : "Topic finished: solved without help",
            },
          ]
        : []),
    ],
    flows: [
      ...ids.slice(1).map((to, index) => ({
        from: ids[index]!,
        to,
        what: what(index),
      })),
      ...(ahead
        ? [{ from: "course", to: ahead.id, what: "at the same time" }]
        : []),
      ...(ahead && joint
        ? [{ from: ahead.id, to: joint.id, what: OUT[ahead.step]! }]
        : []),
    ],
    moments: storyMoments(moments),
  };
}

/**
 * What came of the steps that no model does: null when nothing yet, undefined
 * when the run has no such step.
 */
function ownSteps(
  events: readonly Happened[],
  placed: readonly Placed[],
  moments: readonly Moment[],
) {
  const has = (part: Part) => placed.some((each) => each.part === part);
  const isAnswer = (kind: string) => (moment: Moment) =>
    moment.type === "task_answered" && (dataOf(moment).kind ?? "try") === kind;
  const isOf =
    (...types: string[]) =>
    (moment: Moment) =>
      types.includes(moment.type);
  /** "answered the first task after 4 min 2 s", one after the other. */
  const told = (...which: Array<(moment: Moment) => boolean>) => {
    const own = moments.filter((moment) => which.some((is) => is(moment)));
    return own.length === 0
      ? null
      : own
          .map(
            ({ did, after }) =>
              `${did.charAt(0).toLowerCase()}${did.slice(1)}${after === null ? "" : ` after ${spanText(after)}`}`,
          )
          .join(", then ");
  };
  const written = events.findLast(({ type }) => type === "chapter_written");
  const next = written && moments.find(({ at }) => time(at) > time(written.at));

  return (part: Part, step: string): string | null | undefined => {
    switch (step) {
      case "@answer": {
        const gave =
          part === "first"
            ? told(isAnswer("try"), isOf("try_skipped"))
            : told(isAnswer("practise"), isOf("task_given_up"));
        return gave ?? (has(part) ? null : undefined);
      }
      case "@explain":
        return (
          told(isAnswer("explain"), isOf("explanation_skipped")) ??
          (moments.some(isOf("explanation_begun")) ? null : undefined)
        );
      case "@mark":
        return told(isOf("passage_marked")) ?? undefined;
      case "@save":
        return written
          ? chapterText(written)
          : has("chapter")
            ? null
            : undefined;
      default:
        if (!written) return undefined;
        return next?.after
          ? `went on after ${spanText(next.after)}`
          : "still reading, or gone";
    }
  };
}

const chapterText = (event: Happened) => {
  const { words, uncertain } = dataOf(event);
  return [
    words === undefined ? "the chapter" : counted(words, "word"),
    ...(uncertain
      ? [`${counted(uncertain, "passage")} marked as in doubt`]
      : []),
  ].join(", ");
};

import { stepGave, storyCall } from "@/features/tutoring/domain/call-results";
import {
  dataOf,
  momentsOf,
  storyMoments,
  waitedFor,
  type Happened,
  type Moment,
  type TimedCall,
} from "@/features/tutoring/domain/moments";
import { TUTORING_TASK_TEXTS } from "@/features/tutoring/domain/task-texts";
import {
  counted,
  spanText,
  type RunStory,
  type StepText,
  type StoryStep,
} from "@/lib/run-story";

/**
 * How a Student learned one topic, read from the record of its run alone. It
 * tells what is there: any step may be missing, come at another time, or be
 * one that the app no longer has.
 */

type Part = "first" | "chapter" | "passage" | "explain" | "new";
const PARTS: Record<Part, string> = {
  first: "The first task",
  chapter: "The chapter",
  passage: "Marked passages",
  explain: "Explaining from memory",
  new: "New tasks",
};

/** The steps of each part in order; those with an @ are no AI calls. */
const ORDER: Record<Part, string[]> = {
  first: ["try_task", "solve", "@answer", "check_answer"],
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

/** Steps of earlier versions, which older runs still hold. */
const RETIRED: Partial<Record<string, StepText>> = {
  chapter_case: {
    title: "Find a case for the chapter",
    does: "Looked for a small situation in which the obvious answer is wrong, so that the chapter starts with a real question.",
    gets: "The topic, the passages, exercises, and the student's mistake if there was one.",
    gives: "One case and the wrong thought it corrects.",
    then: "The plan of the chapter was built on it.",
  },
};

/** What a task of the tutoring is for, also one that the app no longer has. */
export function tutoringTaskText(task: string): StepText | null {
  const texts: Partial<Record<string, StepText>> = TUTORING_TASK_TEXTS;
  return texts[task] ?? RETIRED[task] ?? null;
}

const unknownText = (task: string): StepText => ({
  title: task.charAt(0).toUpperCase() + task.slice(1).replaceAll("_", " "),
  does: "A step of another version of the app, which this one can't explain. Open its calls to read what it did.",
  gets: "See its calls.",
  gives: "See its calls.",
  then: "Not known.",
});

/** The steps that no model does. */
const OWN_TEXTS: Record<string, StepText & { by: "code" | "student" }> = {
  "@answer": {
    by: "student",
    title: "The student solves it",
    does: "The student works on the task and hands in an answer. They can also skip the first task, or give up a later one.",
    gets: "The task, with the figures it needs. Never the prepared solution.",
    gives: "An answer.",
    then: "Another call checks it. A new task stays open after a wrong answer.",
  },
  "@save": {
    by: "code",
    title: "Save the chapter",
    does: "Puts the repairs in, leaves out a drawing that can't be shown, and marks what is still in doubt.",
    gets: "The last version of the chapter.",
    gives: "The chapter as the student reads it.",
    then: "Stored in course_files, under chapters/.",
  },
  "@read": {
    by: "student",
    title: "The student reads it",
    does: "The student reads. They can ask the tutor something, or mark a passage as unclear, wrong or too long.",
    gets: "The chapter.",
    gives: "Nothing that a model sees.",
    then: "They go on when they like: they explain the topic, or ask for a new task.",
  },
  "@mark": {
    by: "student",
    title: "The student marks a passage",
    does: "The student marks a passage of the chapter as unclear, wrong or too long, with a note if they like.",
    gets: "The chapter.",
    gives: "The passage, the mark and the note.",
    then: "A call rewrites the passage or defends it.",
  },
  "@explain": {
    by: "student",
    title: "The student explains it",
    does: "The student closes the chapter and explains the topic in their own words, by typing or speaking. The tutor asks back at most twice.",
    gets: "The question of the topic, and what the tutor asked back.",
    gives: "An explanation.",
    then: "Another call judges it. The student can also skip it.",
  },
};

/** What goes on from each step to the one after it. */
const OUT: Record<string, string> = {
  try_task: "a task",
  next_task: "a new task",
  solve: "the task, once it is solved",
  "@answer": "the answer",
  check_answer: "the verdict and the mistake",
  chapter_sources: "the chosen passages",
  chapter_case: "the case",
  chapter_plan: "the plan",
  chapter_write: "the chapter",
  chapter_reader: "the chapter, written again if needed",
  chapter_facts: "what is false, if anything",
  chapter_correct: "the repairs",
  "passage-chapter_facts": "the passage, once it is checked",
  "@save": "the chapter",
  "@read": "when they are ready",
  "@mark": "the passage and the note",
  chapter_passage: "a new passage, or why it stays",
  "@explain": "the explanation",
  check_explanation: "what was false or missing",
};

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
  return calls
    .toSorted((a, b) => time(a.startedAt) - time(b.startedAt))
    .map((call) => {
      const { task } = call;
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
  "The student learns one topic. They first solve a task. If the answer is right, the topic is finished. If not, the tutor writes a chapter for them, starting from what went wrong. Then they explain the topic from memory and solve new tasks, until one is right without help. Every AI call sees only what it is sent, so one that checks doesn't know what the one that wrote was thinking.";

/** Four boxes in a row, and the next row back, so that all arrows are short. */
const spot = (index: number): [number, number] => {
  const row = Math.floor(index / 4);
  return [row % 2 === 0 ? index % 4 : 3 - (index % 4), row];
};

export function topicStory(
  events: readonly Happened[],
  calls: readonly TimedCall[],
): RunStory {
  const placed = placeCalls(events, calls);
  const partOf = new Map(placed.map(({ call, part }) => [call.id, part]));
  const idOf = (part: Part, step: string) => `${part}-${step.replace("@", "")}`;
  const textOf = (task: string) => tutoringTaskText(task) ?? unknownText(task);
  const moments = momentsOf(events, calls, ({ id, task }) => ({
    id: idOf(partOf.get(id)!, task),
    title: textOf(task).title,
  }));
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
          ...textOf(step),
          ...base,
          by: "ai" as const,
          gave: stepGave(its),
          calls: its.map(storyCall),
          waited: waitedFor(moments, base.id),
        },
      ];
    }),
  );
  const steps = found.map((each, index): StoryStep => ({
    ...each,
    at: spot(index + 1),
  }));
  const isFinished = events.some((event) => {
    const { kind, verdict, helped } = dataOf(event);
    return (
      event.type === "answer_checked" &&
      kind !== "explain" &&
      verdict === "correct" &&
      !helped
    );
  });
  const ids = ["course", ...steps.map(({ id }) => id)];
  if (isFinished) ids.push("finished");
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
              at: spot(steps.length + 1),
              kind: "stored" as const,
              title: "Topic finished: solved without help",
            },
          ]
        : []),
    ],
    flows: ids.slice(1).map((to, index) => ({
      from: ids[index]!,
      to,
      what:
        index === 0
          ? "passages, exercises"
          : (OUT[ids[index]!] ?? OUT[found[index - 1]!.step] ?? "its answer"),
    })),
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

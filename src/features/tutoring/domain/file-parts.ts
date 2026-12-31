import type { z } from "zod";
import {
  placePages,
  type Part,
  type Place,
  type Question,
  type Topic,
} from "@/features/tutoring/domain/course-map";
import type { Passage } from "@/features/tutoring/domain/passages";
import {
  ASIDE,
  type cutTopicsSchema,
  type foundPartsSchema,
  type listTasksSchema,
} from "@/features/tutoring/domain/preparation-calls";

/**
 * What the calls about one Material become: its parts, their topics and their
 * tasks. A model answers with numbers of passages, and the code here checks
 * them, so that no passage is lost, doubled or made up.
 */

/** An answer that has the right form but can't be used. */
export class UnusableAnswer extends Error {}

/** A part as it was found, before anything looked into it. */
export type FoundPart = Pick<Part, "title" | "kind" | "place">;

/**
 * A part with all that the calls about its Material say. It and its topics
 * have an id when the Course knew them before.
 */
export type FilePart = Omit<Part, "id" | "copies" | "repeats" | "gone"> & {
  id?: string;
  topics: FileTopic[];
  questions: Array<Omit<Question, "id" | "part" | "topic" | "announced">>;
};
export type FileTopic = Omit<Topic, "id" | "part" | "needs"> & { id?: string };

type Range = { from: number; to: number };

/** Letters and digits alone, to compare what a model copied. */
export const plain = (text: string) =>
  text.toLowerCase().replace(/[^\p{L}\d§]+/gu, "");

/** Runs of passages that follow each other, with their pages. */
export function placesOf(passages: readonly Passage[]): Place[] {
  const places: Place[] = [];
  for (const { document, number, pageFrom, pageTo } of passages) {
    const last = places.at(-1);
    if (last?.document === document && last.to === number - 1) {
      last.to = number;
      last.pageTo = Math.max(last.pageTo, pageTo);
    } else {
      places.push({ document, from: number, to: number, pageFrom, pageTo });
    }
  }
  return places;
}

/** One run from the first to the last of these passages. */
const placeOf = (passages: readonly Passage[]): Place => ({
  document: passages[0]!.document,
  from: passages[0]!.number,
  to: passages.at(-1)!.number,
  pageFrom: Math.min(...passages.map(({ pageFrom }) => pageFrom)),
  pageTo: Math.max(...passages.map(({ pageTo }) => pageTo)),
});

export const passagesIn = (
  passages: readonly Passage[],
  { from, to }: Range,
): Passage[] => passages.filter(({ number }) => number >= from && number <= to);

const chars = (passages: readonly Passage[]) =>
  passages.reduce((sum, { markdown }) => sum + markdown.length, 0);

/** The headings inside a passage: Markdown headings and bold lines. */
const headingsIn = (markdown: string) =>
  markdown
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => /^(#{1,3} .+|\*\*[^*]+\*\*[ .\d]*)$/.test(line))
    .map((line) => line.replace(/[#*]/g, "").trim().slice(0, 80));

/** A line for each passage, enough to see where a part of a file starts. */
export const skeleton = (passages: readonly Passage[]): string =>
  passages
    .map((passage) => {
      const start = passage.markdown.replace(/\s+/g, " ").trim().slice(0, 90);
      const inside = headingsIn(passage.markdown).filter(
        (heading) => !start.includes(heading.slice(0, 40)),
      );
      return `[${passage.number}] ${placePages(passage)}, ${passage.label}: ${start}${inside.length > 0 ? ` … headings inside: ${inside.join(" | ")}` : ""}`;
    })
    .join("\n");

/** Passages as the calls about one part read them. */
export const numberedText = (passages: readonly Passage[]): string =>
  passages
    .map(
      (passage) =>
        `[${passage.number}] ${placePages(passage)}, ${passage.label}\n${passage.markdown.trim()}`,
    )
    .join("\n\n");

/**
 * As much of a title as is printed: a model likes to complete the number of a
 * lecture that isn't there.
 */
function printedTitle(title: string, text: string): string | null {
  const isPrinted = (words: string) =>
    plain(words).length > 1 && text.includes(plain(words));
  if (isPrinted(title)) return title.trim();
  const pieces = title.split(/\s*[:–—|]\s*|\s+-\s+/).filter(isPrinted);
  return pieces.join(": ").trim() || null;
}

/** The parts of a Material, from its first passage to its last. */
export function partsOf(
  { parts }: z.infer<typeof foundPartsSchema>,
  passages: readonly Passage[],
): FoundPart[] {
  const starts = parts
    .filter(({ from }) => passages.some(({ number }) => number === from))
    .toSorted((a, b) => a.from - b.from)
    .filter(({ from }, index, all) => from !== all[index - 1]?.from);
  if (starts.length === 0) throw new UnusableAnswer("There is no part.");
  return starts.map(({ title, kind, from }, index) => {
    const own = passagesIn(passages, {
      from: index === 0 ? 1 : from,
      to: (starts[index + 1]?.from ?? Infinity) - 1,
    });
    const [first] = own;
    const place = placeOf(own);
    const name = first!.documentName;
    const text = plain(
      [name, ...own.map(({ markdown }) => markdown)].join(" "),
    );
    const other =
      starts.length === 1
        ? name
        : (first!.heading ?? `${name}, ${placePages(place)}`);
    return { title: printedTitle(title, text) ?? other, kind, place };
  });
}

/** What one call can divide well. A normal lecture has half of it. */
const MOST_CHARS = 80_000;

/** The same of a call that lists every question or solution. */
export const MOST_TASK_CHARS = 40_000;

/** The passages of a part in portions, cut where a new heading starts. */
export function portionsOf(
  passages: readonly Passage[],
  most = MOST_CHARS,
): Passage[][] {
  const count = Math.ceil(chars(passages) / most);
  const size = chars(passages) / count;
  const portions: Passage[][] = [[]];
  for (const passage of passages) {
    const portion = portions.at(-1)!;
    const length = chars(portion);
    const isNew = passage.heading !== portion.at(-1)?.heading;
    if (
      portion.length > 0 &&
      portions.length < count &&
      length + passage.markdown.length / 2 > (isNew ? 0.8 : 1.2) * size
    ) {
      portions.push([passage]);
    } else {
      portion.push(passage);
    }
  }
  return portions;
}

/**
 * The topics of some passages of a part. Every passage ends up in one topic
 * or aside: one that the answer forgot goes to the topic before it.
 */
export function topicsOf(
  answer: z.infer<typeof cutTopicsSchema>,
  passages: readonly Passage[],
): Pick<FilePart, "topics" | "aside" | "printed" | "plan"> {
  type Owner =
    { topic: (typeof answer.topics)[number] } | { why: (typeof ASIDE)[number] };
  const owners = new Map<number, Owner>();
  const take = (ranges: Range[], owner: Owner) => {
    for (const { number } of ranges.flatMap((range) =>
      passagesIn(passages, range),
    )) {
      if (!owners.has(number)) owners.set(number, owner);
    }
  };
  for (const topic of answer.topics) take(topic.passages, { topic });
  for (const { passages: ranges, why } of answer.aside) take(ranges, { why });

  const taken = answer.topics.filter((topic) =>
    [...owners.values()].some(
      (owner) => "topic" in owner && owner.topic === topic,
    ),
  );
  const pages = new Set(passages.map(({ pageFrom }) => pageFrom)).size;
  // By far more than any material needs: then every page became a topic.
  if (taken.length > Math.max(3, pages / 2, chars(passages) / 1_000)) {
    throw new UnusableAnswer(`${taken.length} topics are too many.`);
  }
  if (owners.size === 0) throw new UnusableAnswer("It names no passage.");
  let before: Owner = taken[0]
    ? { topic: taken[0] }
    : { why: "nothing to learn" };
  for (const { number } of passages) {
    const owner = owners.get(number);
    if (!owner) owners.set(number, before);
    else if ("topic" in owner) before = owner;
  }

  const of = (is: (owner: Owner) => boolean) =>
    placesOf(passages.filter(({ number }) => is(owners.get(number)!)));
  const text = (ranges: Range[]) =>
    passages
      .filter(({ number }) =>
        ranges.some(({ from, to }) => number >= from && number <= to),
      )
      .map(({ markdown }) => markdown.trim())
      .join("\n");
  return {
    topics: taken.map((topic) => {
      const places = of((owner) => "topic" in owner && owner.topic === topic);
      const own = plain(text(places));
      return {
        title: topic.title.trim(),
        question: topic.question.trim(),
        terms: topic.terms.filter((term) => own.includes(plain(term))),
        places,
      };
    }),
    aside: ASIDE.flatMap((why) =>
      of((owner) => "why" in owner && owner.why === why).map((place) => ({
        place,
        why,
      })),
    ).toSorted((a, b) => a.place.from - b.place.from),
    printed: answer.place.trim(),
    plan: text(answer.plan).slice(0, MOST_PLAN_CHARS),
  };
}

const MOST_PLAN_CHARS = 1_500;

type ListedTasks = z.infer<typeof listTasksSchema>["tasks"];
type ListedTask = ListedTasks[number];

/**
 * The tasks of an answer. It is refused when it lists none in an exam or a
 * sheet, or some that stand nowhere, unless it `mayMiss` them.
 */
export function listedTasks(
  { tasks }: z.infer<typeof listTasksSchema>,
  passages: readonly Passage[],
  { hasTasks, mayMiss }: { hasTasks: boolean; mayMiss: boolean },
): ListedTasks {
  const known = tasks.filter((task) => passagesIn(passages, task).length > 0);
  if (!mayMiss && (known.length < tasks.length || (hasTasks && !known.length)))
    throw new UnusableAnswer("Tasks are missing.");
  return known;
}

/**
 * The questions of a task that was cut in two. A first half without any is a
 * question itself, and one that was cut too was listed twice.
 */
function joinedQuestions(first: ListedTask, second: ListedTask) {
  const twinOf = (
    { label }: { label: string },
    all: ListedTask["questions"],
  ) =>
    label.trim() === ""
      ? undefined
      : all.find((other) => plain(other.label) === plain(label));
  const before =
    first.questions.length === 0 && second.questions.length > 0
      ? [{ label: "", points: null, asks: first.label }]
      : first.questions;
  return [
    ...before.map((question) => ({
      ...question,
      points:
        question.points ?? twinOf(question, second.questions)?.points ?? null,
    })),
    ...second.questions.filter((question) => !twinOf(question, before)),
  ];
}

/**
 * The tasks of several portions; one that was cut in two is one again. Only a
 * number tells it from two tasks that are both called "Exercise".
 */
export const joinedTasks = (portions: readonly ListedTasks[]): ListedTasks =>
  portions.flat().reduce<ListedTasks>((all, task) => {
    const before = all.at(-1);
    const isCut =
      before &&
      /\d/.test(task.label) &&
      plain(before.label) === plain(task.label) &&
      portions.some((portion) => portion[0] === task);
    if (!isCut) return [...all, task];
    return [
      ...all.slice(0, -1),
      {
        ...before,
        to: Math.max(before.to, task.to),
        points: before.points ?? task.points,
        questions: joinedQuestions(before, task),
      },
    ];
  }, []);

/**
 * The questions of a part's tasks. Points that only the whole task prints are
 * spread over the questions without their own. A solution printed in the same
 * part belongs to the task before it.
 */
export function questionsOf(
  tasks: ListedTasks,
  /** All passages of the part, also the ones that the call didn't get. */
  passages: readonly Passage[],
): FilePart["questions"] {
  const known = tasks
    .map((task) => ({ task, own: passagesIn(passages, task) }))
    .filter(({ own }) => own.length > 0)
    .toSorted((a, b) => a.task.from - b.task.from);
  return known.flatMap(({ task, own }) => {
    const next = known.find((other) => other.task.from > task.from);
    const solutions = placesOf(
      passagesIn(passages, {
        from: task.from,
        to: (next?.task.from ?? Infinity) - 1,
      }).filter(({ label }) => label === "solution"),
    );
    const questions =
      task.questions.length > 0
        ? task.questions
        : [{ label: "", points: task.points, asks: task.label }];
    const printed = questions.reduce(
      (sum, { points }) => sum + (points ?? 0),
      0,
    );
    const open = questions.filter(({ points }) => points === null).length;
    const rest =
      task.points === null
        ? null
        : Math.max(0, task.points - printed) / Math.max(1, open);
    return questions.map(({ label, points, asks }) => ({
      label: `${task.label} ${label}`.trim(),
      asks: asks.trim(),
      points: points ?? rest,
      place: placeOf(own),
      solutions,
    }));
  });
}

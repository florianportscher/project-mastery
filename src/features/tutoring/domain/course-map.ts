import { z } from "zod";

/**
 * `map.json`: what a preparation found in the Materials. It points to their
 * passages and never retells them, so code can check it, and whoever needs
 * the content reads the original.
 */

export const MAP_FILE = "map.json";

/** Passages of one document that follow each other, by their numbers. */
const placeSchema = z.object({
  document: z.string(),
  from: z.number(),
  to: z.number(),
  pageFrom: z.number(),
  pageTo: z.number(),
});
export type Place = z.infer<typeof placeSchema>;

export const PART_KINDS = [
  "teaching",
  "exercises",
  "exam",
  "solutions",
  "other",
] as const;

const documentSchema = z.object({
  /** D1, D2, … */
  id: z.string(),
  materialId: z.string(),
  name: z.string(),
});

/** One lecture, chapter, sheet, exam or its solutions, in whatever file. */
const partSchema = z.object({
  /** P1, P2, … */
  id: z.string(),
  title: z.string(),
  kind: z.enum(PART_KINDS),
  place: placeSchema,
  /** What it prints about its own place, and of the plan of the Course. */
  printed: z.string().default(""),
  plan: z.string().default(""),
  /**
   * Whether its file was deleted. It stays for the topics the Student began
   * in it, or as an exam they keep, which may be uploaded again.
   */
  gone: z.boolean().default(false),
  /** Passages that no topic, question or solution has, and why. */
  aside: z.array(z.object({ place: placeSchema, why: z.string() })),
  /** Other parts that print most of its tasks, or whose tasks it prints. */
  copies: z.array(z.string()),
  /** The parts whose tasks it solves, also once their file was deleted. */
  solves: z.array(z.string()).optional(),
  /** What tells its text from others (`sketchOf`), for when its file is gone. */
  sketch: z.string().optional(),
  /** What a kept exam asked, to find its solutions once its file is gone. */
  asked: z.array(z.object({ label: z.string(), asks: z.string() })).optional(),
  /** The old exam that this one is, once more, such as with solutions. */
  repeats: z.string().nullable(),
  /** The AI calls that looked at it, by their task. */
  calls: z.record(z.string(), z.array(z.string())),
});

const topicSchema = z.object({
  /**
   * t1, t2, … What a Student did is stored under it, so it never changes its
   * meaning. The order to learn the topics is that of the list.
   */
  id: z.string(),
  /** The part that teaches it first. */
  part: z.string(),
  title: z.string(),
  /** The question it answers, for somebody who hasn't learned it. */
  question: z.string(),
  terms: z.array(z.string()),
  /**
   * Also in later parts that teach the same again. Empty when its passages are
   * gone or belong to another topic by now, and only what the Student did in
   * it is left. `added` is when a later file brought them to the topic.
   */
  places: z.array(placeSchema.extend({ added: z.iso.datetime().optional() })),
  /** The earlier topics it directly builds on. Older maps know of none. */
  needs: z.array(z.string()).default([]),
});

/** How much an exercise counts for its topic, and whether it is a task. */
export const WEIGHTS = ["full", "little", "none"] as const;
export type Weight = (typeof WEIGHTS)[number];

/** Exercises of the same sort, such as the quick checks on the slides. */
const groupSchema = z.object({
  /** G1, G2, … The Student's decision is stored under it. */
  id: z.string(),
  name: z.string(),
  /** What is suggested to the Student; nothing before it was measured. */
  weight: z.enum(WEIGHTS).optional(),
});
export type ExerciseGroup = z.infer<typeof groupSchema>;

const questionSchema = z.object({
  /** q1, q2, … */
  id: z.string(),
  part: z.string(),
  /** As printed, such as "Problem 2 (a)". */
  label: z.string(),
  asks: z.string(),
  points: z.number().nullable(),
  /** The whole task it belongs to. */
  place: placeSchema,
  /** The one topic it tests, or null when no Material teaches it. */
  topic: z.string().nullable(),
  /** The announced part that will teach it. */
  announced: z.string().nullable(),
  /** Its printed solutions, wherever they stand. */
  solutions: z.array(placeSchema),
  /**
   * The group of an exercise, which it keeps, and what it counts itself, as it was
   * measured last. An exam's question has none, nor has any in a map from
   * before there were groups.
   */
  group: z.string().optional(),
  weight: z.enum(WEIGHTS).optional(),
});

/** A lecture that a printed plan names and no Material teaches yet. */
const announcedSchema = z.object({
  /** a1, a2, … */
  id: z.string(),
  title: z.string(),
  /** The part it comes after. */
  after: z.string().nullable(),
});

/** Pages that stand elsewhere since a new version took the place of a file. */
const moveSchema = z.object({
  /** The name of the document, which the new version keeps. */
  name: z.string(),
  /** The old Material and the new one. */
  from: z.string(),
  to: z.string(),
  /** Where page 1, 2, … of the old one stands in the new one. */
  pages: z.array(z.number()),
});
export type Move = z.infer<typeof moveSchema>;

/** A Material that is gone, with the parts it had that no topic is made of. */
const deletedSchema = z.object({
  materialId: z.string(),
  name: z.string(),
  parts: z.array(
    z.object({ id: z.string(), pageFrom: z.number(), pageTo: z.number() }),
  ),
});

export const courseMapSchema = z.object({
  documents: z.array(documentSchema),
  /** What a task or a chapter from before may still come from. */
  deleted: z.array(deletedSchema).optional(),
  /** All moves so far, for work that began before one and ends after it. */
  moves: z.array(moveSchema).optional(),
  /** The ones that teach come first, in the order to learn them. */
  parts: z.array(partSchema),
  topics: z.array(topicSchema),
  questions: z.array(questionSchema),
  announced: z.array(announcedSchema),
  /** The exercises by their sort. One stays also when it is empty by now. */
  groups: z.array(groupSchema).optional(),
  /**
   * A new old exam is there, and not all exercises could be measured by it:
   * the next update tries again.
   */
  gradeAgain: z.boolean().optional(),
  /**
   * The highest numbers given so far. An id is never given again, also when
   * what it named is gone, because a plan or a chapter may still name it.
   */
  last: z
    .object({ documents: z.number(), parts: z.number(), topics: z.number() })
    .optional(),
  /** The AI calls that looked at the whole Course, by their task. */
  calls: z.record(z.string(), z.array(z.string())),
});

/**
 * The kind of a part that is there again, in a new version or a new file:
 * what the Student may keep for the end isn't taken for a sheet by then.
 */
export const kindNow = (
  before: Pick<Part, "kind"> | undefined,
  { kind }: Pick<Part, "kind">,
) =>
  before?.kind === "exam" || before?.kind === "solutions" ? before.kind : kind;

export type SourceDocument = z.infer<typeof documentSchema>;
export type Part = z.infer<typeof partSchema>;
export type Topic = z.infer<typeof topicSchema>;
export type Question = z.infer<typeof questionSchema>;
type Announced = z.infer<typeof announcedSchema>;
export type CourseMap = z.infer<typeof courseMapSchema>;

/** What a question counts. One that nobody graded counts like an exam's. */
export const weightOf = (
  { groups = [] }: Pick<CourseMap, "groups">,
  { group, weight }: Pick<Question, "group" | "weight">,
): Weight => weight ?? groups.find(({ id }) => id === group)?.weight ?? "full";

export const isInPlace = (
  { document, from, to }: Place,
  passage: { document: string; number: number },
) =>
  passage.document === document &&
  passage.number >= from &&
  passage.number <= to;

export const isWithin = (inner: Place, outer: Place) =>
  isInPlace(outer, { document: inner.document, number: inner.from });

/** "p. 3" or "p. 3-5". */
export const placePages = ({
  pageFrom,
  pageTo,
}: Pick<Place, "pageFrom" | "pageTo">) =>
  pageFrom === pageTo ? `p. ${pageFrom}` : `p. ${pageFrom}-${pageTo}`;

/**
 * Whether the Materials still teach a topic, or only what the Student did in
 * it is left.
 */
export const isTaught = ({ places }: Pick<Topic, "places">) =>
  places.length > 0;

/**
 * What a topic builds on, of the topics taught `before` it. One that is gone
 * passes on what it built on itself, so that no chain breaks in the middle.
 */
export function neededOf(
  id: string,
  needsOf: (id: string) => readonly string[],
  { before, all }: { before: readonly string[]; all: readonly string[] },
): string[] {
  const seen = new Set<string>();
  const add = (topic: string) => {
    for (const needed of needsOf(topic)) {
      if (seen.has(needed)) continue;
      seen.add(needed);
      if (!all.includes(needed)) add(needed);
    }
  };
  add(id);
  return before.filter((topic) => seen.has(topic));
}

/** The topics that build on this one, directly or through others. */
export function dependents(
  topics: ReadonlyArray<Pick<Topic, "id" | "needs">>,
  id: string,
): Set<string> {
  const found = new Set<string>();
  const add = (needed: string) => {
    for (const topic of topics) {
      if (found.has(topic.id) || !topic.needs.includes(needed)) continue;
      found.add(topic.id);
      add(topic.id);
    }
  };
  add(id);
  return found;
}

/**
 * What builds on a topic, or null when nothing does. `direct` are the topics
 * that need it themselves. `asksAbove` also picks the questions about those
 * that need it through others, because without it a Student can't solve them
 * either.
 */
export function foundationOf<T extends Pick<Topic, "id" | "needs">>(
  topics: readonly T[],
  id: string,
): { direct: T[]; asksAbove: (question: Question) => boolean } | null {
  const direct = topics.filter(({ needs }) => needs.includes(id));
  if (direct.length === 0) return null;
  const all = dependents(topics, id);
  return {
    direct,
    asksAbove: ({ topic }) => topic !== null && all.has(topic),
  };
}

/**
 * The passages of a topic that a later file brought to it after the Student
 * last saw all of it. Without a time they have not begun it, so that nothing
 * in it is newer than the rest.
 */
export const newPlaces = (
  { places }: Pick<Topic, "places">,
  seenAt: string | undefined,
) =>
  places.filter(
    ({ added }) =>
      added !== undefined &&
      seenAt !== undefined &&
      Date.parse(added) > Date.parse(seenAt),
  );

/**
 * The parts that are old exams, with the points they print. One that is there
 * twice counts once. One whose questions weren't found is there too, because
 * the Student may want to keep it.
 */
export function oldExams({
  parts,
  questions,
}: Pick<CourseMap, "parts" | "questions">) {
  return parts
    .filter(
      ({ kind, repeats, gone }) => kind === "exam" && repeats === null && !gone,
    )
    .map((part) => {
      const own = questions.filter((question) => question.part === part.id);
      const points = own.reduce((sum, { points }) => sum + (points ?? 0), 0);
      return { part, questions: own, points };
    });
}

const examsWithQuestions = (map: Pick<CourseMap, "parts" | "questions">) =>
  oldExams(map).filter(({ questions }) => questions.length > 0);

/** Whether anything is known about what the exam asks. */
export const knowsShares = (map: Pick<CourseMap, "parts" | "questions">) =>
  examsWithQuestions(map).length > 0;

/**
 * How many percent of the old exams the questions picked by `is` make up, by
 * points. Every exam counts the same, and in one without points every
 * question does. Calculated when it is read, so another exam changes nothing
 * that is stored.
 */
export function examShare(
  map: Pick<CourseMap, "parts" | "questions">,
  is: (question: Question) => boolean,
): number {
  const exams = examsWithQuestions(map);
  if (exams.length === 0) return 0;
  const worth = (points: number, question: Question) =>
    points > 0 ? (question.points ?? 0) / points : 1;
  const shares = exams.map(({ questions, points }) => {
    const all = points > 0 ? 1 : questions.length;
    return (
      questions
        .filter(is)
        .reduce((sum, question) => sum + worth(points, question), 0) / all
    );
  });
  return (100 * shares.reduce((sum, share) => sum + share, 0)) / shares.length;
}

/** Old exams whose file was deleted and that the Student kept for the end. */
export const goneExams = ({ parts }: Pick<CourseMap, "parts">): Part[] =>
  // Only a kept one has `asked`: one that prints its tasks may be gone too.
  parts.filter(({ kind, gone, asked }) => kind === "exam" && gone && asked);

/** Questions of old exams that neither a topic nor an announced part has. */
export const uncovered = (question: Question) =>
  question.topic === null && question.announced === null;

export type Section = { part: Part } | { announced: Announced };

/**
 * The lectures in the order to learn them, with the ones that are announced
 * between them. One that only repeats earlier topics is left out.
 */
export function sectionsOf({
  parts,
  topics,
  announced,
}: Pick<CourseMap, "parts" | "topics" | "announced">): Section[] {
  const taught = parts.filter(({ id }) =>
    topics.some((topic) => topic.part === id),
  );
  const following = (after: string | null) =>
    announced
      .filter((each) => each.after === after)
      .map((each) => ({ announced: each }));
  // One that repeats another is not in the list, but may be named here.
  const hidden = parts.filter((part) => !taught.includes(part));
  return [
    ...taught.flatMap((part) => [{ part }, ...following(part.id)]),
    ...hidden.flatMap(({ id }) => following(id)),
    ...following(null),
  ];
}

/**
 * What stays closed while the Student keeps these parts for the end: the
 * parts, others that print the same tasks, and the documents or sections with
 * their printed solutions.
 */
export function closedParts(
  { parts, questions }: Pick<CourseMap, "parts" | "questions">,
  kept: readonly string[],
): Part[] {
  const printed = parts.filter(
    ({ id, copies }) =>
      kept.includes(id) || copies.some((copy) => kept.includes(copy)),
  );
  return parts.filter(
    (part) =>
      printed.includes(part) ||
      (part.kind === "solutions" &&
        solvedParts({ questions }, part).some((solved) =>
          printed.some(({ id }) => id === solved),
        )),
  );
}

/** The parts whose tasks this part solves, as far as anybody found out. */
export const solvedParts = (
  { questions }: Pick<CourseMap, "questions">,
  { place, solves = [] }: Part,
): string[] => [
  ...new Set([
    ...solves,
    ...questions
      .filter(({ solutions }) =>
        solutions.some((solution) => isWithin(solution, place)),
      )
      .map(({ part }) => part),
  ]),
];

/** The pages of the closed parts, also of Materials that are gone. */
export function closedPages(map: CourseMap, kept: readonly string[]) {
  const closed = closedParts(map, kept);
  return [
    ...closed.flatMap(({ place: { document, pageFrom, pageTo } }) =>
      map.documents
        .filter(({ id }) => id === document)
        .map(({ materialId, name }) => ({
          materialId,
          name,
          pageFrom,
          pageTo,
        })),
    ),
    ...(map.deleted ?? []).flatMap(({ materialId, name, parts }) =>
      parts
        .filter(({ id }) => closed.some((part) => part.id === id))
        .map(({ pageFrom, pageTo }) => ({
          materialId,
          name,
          pageFrom,
          pageTo,
        })),
    ),
  ];
}

/** The Materials whose tasks or solutions a new task may come from. */
export const taskMaterialIds = (
  map: CourseMap,
  passages: ReadonlyArray<{ document: string; number: number }>,
): string[] =>
  materialIdsOf(
    map,
    passages
      .filter((passage) =>
        map.parts.some(
          ({ kind, place }) => kind !== "teaching" && isInPlace(place, passage),
        ),
      )
      .map(({ document }) => document),
  );

const materialIdsOf = (
  { documents }: CourseMap,
  ids: readonly string[],
): string[] =>
  documents
    .filter(({ id }) => ids.includes(id))
    .map(({ materialId }) => materialId);

/** A document with the pages of it that are not open. */
type OpenDocument = SourceDocument & {
  closedPages: Array<Pick<Place, "pageFrom" | "pageTo">>;
};

/** The documents of which something is open. */
export function openDocuments(
  map: CourseMap,
  kept: readonly string[],
): OpenDocument[] {
  const closed = closedParts(map, kept);
  return map.documents
    .filter(({ id }) =>
      map.parts.some(
        (part) => part.place.document === id && !closed.includes(part),
      ),
    )
    .map((document) => ({
      ...document,
      closedPages: closed
        .filter(({ place }) => place.document === document.id)
        .map(({ place: { pageFrom, pageTo } }) => ({ pageFrom, pageTo })),
    }));
}

export const isOpenPage = (
  { closedPages }: Pick<OpenDocument, "closedPages">,
  page: number,
) =>
  !closedPages.some(
    ({ pageFrom, pageTo }) => page >= pageFrom && page <= pageTo,
  );

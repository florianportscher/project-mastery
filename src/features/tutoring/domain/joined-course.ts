import type { z } from "zod";
import {
  isInPlace,
  type CourseMap,
  type Part,
  type Place,
  type Question,
  type SourceDocument,
} from "@/features/tutoring/domain/course-map";
import {
  passagesIn,
  placesOf,
  plain,
  type FilePart,
} from "@/features/tutoring/domain/file-parts";
import type { Passage } from "@/features/tutoring/domain/passages";
import type {
  joinPartsSchema,
  matchSolutionsSchema,
  placeQuestionsSchema,
} from "@/features/tutoring/domain/preparation-calls";

/**
 * The parts of all Materials as one Course. This is the only step that looks
 * at all of them, and it changes nothing that the calls about one Material
 * found: it orders, connects and numbers.
 */

type Joined = z.infer<typeof joinPartsSchema>;

/**
 * The Materials in an order of their own, so that the order of the uploads
 * changes nothing that a model is sent.
 */
export const inFixedOrder = <Material extends { id: string; name: string }>(
  materials: readonly Material[],
): Material[] => {
  const byName = new Intl.Collator("en", { numeric: true });
  return materials.toSorted(
    (a, b) => byName.compare(a.name, b.name) || byName.compare(a.id, b.id),
  );
};

const isTaught = ({ topics }: FilePart) => topics.length > 0;

/**
 * What the join is sent: the parts that teach, and all topics numbered
 * through. Null when there is nothing to put in order and no printed plan.
 */
export function joinText(files: readonly FilePart[]): string | null {
  const taught = files.filter(isTaught);
  if (taught.length < 2 && taught.every(({ plan }) => !plan)) return null;
  const documents = [...new Set(taught.map(({ place }) => place.document))];
  let number = 0;
  return taught
    .map(({ title, place, printed, plan, topics }, index) =>
      [
        `MATERIAL ${index + 1} (file ${documents.indexOf(place.document) + 1}): ${title}`,
        `Place: ${printed || "nothing printed"}`,
        ...(plan ? [`Printed plan:\n${plan}`] : []),
        `Topics:\n${topics.map((topic) => `${++number}. ${topic.title}: ${topic.question}`).join("\n")}`,
      ].join("\n"),
    )
    .join("\n\n");
}

/** The numbers from 1 to `count`, first the ones the answer puts in order. */
function wholeOrder(
  order: readonly number[],
  taught: readonly FilePart[],
): number[] {
  const whole = [...new Set(order)].filter((number) => taught[number - 1]);
  taught.forEach(({ place }, index) => {
    const number = index + 1;
    if (whole.includes(number)) return;
    // One the answer forgot stays behind the part before it in its file.
    const before = whole.findLastIndex(
      (other) =>
        taught[other - 1]!.place.document === place.document && other < number,
    );
    whole.splice(before === -1 ? whole.length : before + 1, 0, number);
  });
  return whole;
}

/** The Course with its topics, still without the questions of old exams. */
export function joinedCourse(
  documents: SourceDocument[],
  files: readonly FilePart[],
  { order, same, announced }: Joined,
  calls: string[],
): CourseMap {
  const taught = files.filter(isTaught);
  const inOrder = wholeOrder(order, taught).map(
    (number) => taught[number - 1]!,
  );
  const others = files.filter((part) => !isTaught(part));
  const parts = [...inOrder, ...others].map((part, index) => ({
    part,
    id: `P${index + 1}`,
  }));
  const idOf = (wanted: FilePart) =>
    parts.find(({ part }) => part === wanted)!.id;

  // Numbered as in `joinText`.
  const numbered = taught.flatMap((part) =>
    part.topics.map((topic) => ({ part, topic })),
  );
  type Draft = (typeof numbered)[number];
  const position = ({ part }: Draft) => inOrder.indexOf(part);
  const firstOf = new Map<Draft, Draft>();
  const root = (draft: Draft): Draft => {
    const first = firstOf.get(draft);
    return first ? root(first) : draft;
  };
  for (const { topic, again } of same) {
    const [one, two] = [numbered[topic - 1], numbered[again - 1]];
    if (!one || !two || one.part === two.part) continue;
    const [first, second] = [root(one), root(two)].toSorted(
      (a, b) => position(a) - position(b),
    ) as [Draft, Draft];
    if (first.part !== second.part) firstOf.set(second, first);
  }
  const topics = numbered
    .filter((draft) => !firstOf.has(draft))
    .toSorted((a, b) => position(a) - position(b))
    .map((draft, index) => {
      const again = numbered.filter(
        (other) => other !== draft && root(other) === draft,
      );
      return {
        id: `t${index + 1}`,
        part: idOf(draft.part),
        title: draft.topic.title,
        question: draft.topic.question,
        terms: [
          ...new Set([draft, ...again].flatMap(({ topic }) => topic.terms)),
        ],
        places: [draft, ...again].flatMap(({ topic }) => topic.places),
      };
    });

  const printed = plain(
    taught.map((part) => `${part.printed} ${part.plan}`).join(" "),
  );
  const titles = taught.map(({ title }) => plain(title));
  const expected = announced.filter(
    ({ title }, index) =>
      plain(title).length > 1 &&
      // A model also announces what it would expect.
      printed.includes(plain(title)) &&
      !titles.some((known) => known.includes(plain(title))) &&
      announced.findIndex((other) => plain(other.title) === plain(title)) ===
        index,
  );
  let question = 0;
  return {
    documents,
    parts: parts.map(({ part, id }) => ({
      id,
      title: part.title,
      kind: part.kind,
      place: part.place,
      aside: part.aside,
      copies: [],
      repeats: null,
      calls: part.calls,
    })),
    topics,
    questions: parts.flatMap(({ part, id }) =>
      part.questions.map((each) => ({
        ...each,
        id: `q${++question}`,
        part: id,
        // An exercise inside a lecture belongs to the topic it stands in.
        topic:
          topics.find(({ places }) =>
            places.some((place) =>
              isInPlace(place, {
                document: each.place.document,
                number: each.place.from,
              }),
            ),
          )?.id ?? null,
        announced: null,
      })),
    ),
    announced: expected.map(({ title, after }, index) => ({
      id: `a${index + 1}`,
      title: title.trim(),
      after: after && taught[after - 1] ? idOf(taught[after - 1]!) : null,
    })),
    calls: { join_parts: calls },
  };
}

/** The parts whose questions still need a topic: exams and exercise sheets. */
export const partsToPlace = ({ parts, questions, topics }: CourseMap): Part[] =>
  parts.filter(
    ({ id }) =>
      questions.some(({ part }) => part === id) &&
      !topics.some(({ part }) => part === id),
  );

const questionLine = ({ label, asks }: Question, index: number) =>
  `${index + 1}. ${label}: ${asks}`;

/** What the call that places the questions of one part is sent before it. */
export const topicsText = ({ topics, announced }: CourseMap): string =>
  [
    "TOPICS",
    ...topics.map(
      ({ title, question, terms }, index) =>
        `${index + 1}. ${title}: ${question} (${terms.join(", ")})`,
    ),
    "",
    "ANNOUNCED, NO MATERIAL YET",
    ...(announced.length > 0
      ? announced.map(
          ({ title }, index) => `${topics.length + index + 1}. ${title}`,
        )
      : ["none"]),
  ].join("\n");

export const questionLines = (questions: readonly Question[]): string =>
  questions.map(questionLine).join("\n");

/** Where questions belong, by the ids of the map. */
export type Placed = Pick<Question, "id" | "topic" | "announced">[];

/**
 * The answer about these questions. One that it forgot, or put at a number
 * that isn't there, is left out: only "none" means that nothing teaches it.
 */
export function placedQuestions(
  { placed }: z.infer<typeof placeQuestionsSchema>,
  { topics, announced }: CourseMap,
  questions: readonly Question[],
): Placed {
  const targets = [
    ...topics.map(({ id }) => ({ topic: id, announced: null })),
    ...announced.map(({ id }) => ({ topic: null, announced: id })),
  ];
  return questions.flatMap(({ id }, index) => {
    const answer = placed.find(({ question }) => question === index + 1);
    const target =
      answer?.topic === null
        ? { topic: null, announced: null }
        : answer && targets[answer.topic - 1];
    return target ? [{ id, ...target }] : [];
  });
}

/** All questions of the Course, numbered, under the part they stand in. */
export const allQuestions = ({ parts, questions }: CourseMap): string => {
  let part = "";
  return questions
    .map((question, index) => {
      const isNew = question.part !== part;
      part = question.part;
      const title = parts.find(({ id }) => id === part)?.title;
      return `${isNew ? `\n${title}\n` : ""}${questionLine(question, index)}`;
    })
    .join("\n")
    .trim();
};

/** The printed solutions of one document, by the question they solve. */
export type Solved = Array<{ question: string; places: Place[] }>;

export function solvedQuestions(
  { solves }: z.infer<typeof matchSolutionsSchema>,
  { questions }: CourseMap,
  passages: readonly Passage[],
): Solved {
  return solves.flatMap(({ question, ...range }) => {
    const solved = question === null ? undefined : questions[question - 1];
    const places = placesOf(passagesIn(passages, range));
    return solved && places.length > 0 ? [{ question: solved.id, places }] : [];
  });
}

/** The finished map: with the topics of the questions and their solutions. */
export function connected(
  map: CourseMap,
  placed: Array<{ part: string; calls: string[]; questions: Placed }>,
  solved: Array<{ part: string; calls: string[]; solutions: Solved }>,
): CourseMap {
  const places = new Map(
    placed.flatMap(({ questions }) => questions).map((each) => [each.id, each]),
  );
  const solutions = solved.flatMap((each) => each.solutions);
  const callsOf = (
    id: string,
    list: Array<{ part: string; calls: string[] }>,
  ) => list.filter(({ part }) => part === id).flatMap(({ calls }) => calls);
  return {
    ...map,
    parts: map.parts.map((part) => ({
      ...part,
      calls: {
        ...part.calls,
        place_questions: callsOf(part.id, placed),
        match_solutions: callsOf(part.id, solved),
      },
    })),
    questions: map.questions.map((question) => ({
      ...question,
      ...places.get(question.id),
      solutions: [
        ...question.solutions,
        ...solutions
          .filter((each) => each.question === question.id)
          .flatMap((each) => each.places),
      ],
    })),
  };
}

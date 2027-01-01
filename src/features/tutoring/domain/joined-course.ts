import type { z } from "zod";
import {
  isInPlace,
  neededOf,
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
  type FileTopic,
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

const hasTopics = ({ topics }: FilePart) => topics.length > 0;

/** The parts that a join is asked about, first those that are there. */
const partsToJoin = (
  files: readonly FilePart[],
  missing: readonly FilePart[],
) => [...files, ...missing].filter(hasTopics);

/** A topic with its terms: they show what another one may build on. */
const topicLine = ({
  title,
  question,
  terms,
}: Pick<FileTopic, "title" | "question" | "terms">) =>
  `${title}: ${question}${terms.length > 0 ? ` (${terms.join(", ")})` : ""}`;

/**
 * What the join is sent: the parts that teach, and all topics numbered
 * through. Of the `missing` ones, whose file was deleted, one may be there
 * again in another file. Null when there is nothing to put in order and no
 * printed plan.
 */
export function joinText(
  files: readonly FilePart[],
  missing: readonly FilePart[] = [],
): string | null {
  const taught = partsToJoin(files, missing);
  if (taught.length < 2 && taught.every(({ plan }) => !plan)) return null;
  const documents = [...new Set(taught.map(({ place }) => place.document))];
  let number = 0;
  return taught
    .map((part, index) => {
      const { title, place, printed, plan, topics } = part;
      const file = missing.includes(part)
        ? "its file was deleted"
        : `file ${documents.indexOf(place.document) + 1}`;
      return [
        `MATERIAL ${index + 1} (${file}): ${title}`,
        `Place: ${printed || "nothing printed"}`,
        ...(plan ? [`Printed plan:\n${plan}`] : []),
        `Topics:\n${topics.map((topic) => `${++number}. ${topicLine(topic)}`).join("\n")}`,
      ].join("\n");
    })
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

export type Numbers = NonNullable<CourseMap["last"]>;

type Draft = { part: FilePart; topic: FileTopic };

/**
 * The topics that are one, in groups: by the pairs of the answer and by their
 * ids. Two of the same part stay apart, however the answer names them, and so
 * do two that a Student already knows as two.
 */
function groupsOf(drafts: Draft[], same: Joined["same"]): Draft[][] {
  const groups = new Map(drafts.map((draft) => [draft, [draft]]));
  const join = (one: Draft | undefined, two: Draft | undefined) => {
    if (!one || !two || groups.get(one) === groups.get(two)) return;
    const all = [...groups.get(one)!, ...groups.get(two)!];
    const ids = all.flatMap(({ topic }) => topic.id ?? []);
    const isApart =
      new Set(all.map(({ part }) => part)).size < all.length ||
      new Set(ids).size > 1;
    if (!isApart) for (const draft of all) groups.set(draft, all);
  };
  for (const draft of drafts) {
    const { id } = draft.topic;
    if (id)
      join(
        drafts.find(({ topic }) => topic.id === id),
        draft,
      );
  }
  for (const { topic, again } of same) {
    join(drafts[topic - 1], drafts[again - 1]);
  }
  return [...new Set(groups.values())];
}

/**
 * The Course with its topics, still without the questions of old exams. What
 * was there `before` keeps its id, and what is new gets the next number.
 */
export function joinedCourse(
  documents: SourceDocument[],
  files: readonly FilePart[],
  { order, same, announced, needs }: Joined,
  {
    before = null,
    missing = [],
    calls,
    now,
  }: {
    before?: Pick<CourseMap, "last" | "groups"> | null;
    missing?: readonly FilePart[];
    calls: string[];
    /** When passages come to a topic that was there before. */
    now: string;
  },
): CourseMap {
  const last = {
    documents: before?.last?.documents ?? 0,
    parts: before?.last?.parts ?? 0,
    topics: before?.last?.topics ?? 0,
  };
  const asked = partsToJoin(files, missing);
  const inOrder = wholeOrder(order, asked)
    .map((number) => asked[number - 1]!)
    .filter((part) => files.includes(part));
  const taught = files.filter(hasTopics);
  const others = files.filter((part) => !hasTopics(part));
  const parts = [...inOrder, ...others].map((part) => ({
    part,
    id: part.id ?? `P${++last.parts}`,
  }));
  const idOf = (wanted: FilePart) =>
    parts.find(({ part }) => part === wanted)?.id ?? null;

  // Numbered as in `joinText`.
  const drafts = asked.flatMap((part) =>
    part.topics.map((topic) => ({ part, topic })),
  );
  const position = ({ part }: Draft) => inOrder.indexOf(part);
  const idOfDraft = new Map<Draft, string>();
  const joined = groupsOf(drafts, same)
    .map((group) => ({
      group,
      id: group.find(({ topic }) => topic.id)?.topic.id,
      taught: group
        .filter(({ part }) => files.includes(part))
        .toSorted((a, b) => position(a) - position(b)),
    }))
    .filter(({ taught }) => taught.length > 0)
    .toSorted((a, b) => {
      const [one, other] = [a.taught[0]!, b.taught[0]!];
      return (
        position(one) - position(other) ||
        one.part.topics.indexOf(one.topic) -
          other.part.topics.indexOf(other.topic)
      );
    })
    .map(({ group, id: known, taught }) => {
      // Under the name that the Student knows.
      const named = taught.find(({ topic }) => topic.id) ?? taught[0]!;
      const id = known ?? `t${++last.topics}`;
      for (const draft of group) idOfDraft.set(draft, id);
      return {
        id,
        part: idOf(taught[0]!.part)!,
        title: named.topic.title,
        question: named.topic.question,
        terms: [...new Set(taught.flatMap(({ topic }) => topic.terms))],
        places: taught.flatMap(({ topic }) =>
          known && !topic.id
            ? topic.places.map((place) => ({ ...place, added: now }))
            : topic.places,
        ),
      };
    });
  const idOfTopic = (number: number) => {
    const draft = drafts[number - 1];
    // Of a deleted file, only the topic that it was has an id.
    return draft && (idOfDraft.get(draft) ?? draft.topic.id);
  };
  const needsOf = (id: string) =>
    needs
      .filter((each) => idOfTopic(each.topic) === id)
      .flatMap((each) =>
        each.needs
          // A link that can't say what it is for is none.
          .filter(({ uses }) => plain(uses).length > 0)
          .flatMap((one) => idOfTopic(one.topic) ?? []),
      );
  const all = joined.map(({ id }) => id);
  const topics = joined.map((topic, index) => ({
    ...topic,
    needs: neededOf(topic.id, needsOf, { before: all.slice(0, index), all }),
  }));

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
    last: {
      ...last,
      documents: Math.max(
        last.documents,
        ...documents.map(({ id }) => Number(id.slice(1))),
      ),
    },
    parts: parts.map(({ part, id }) => ({
      id,
      title: part.title,
      kind: part.kind,
      place: part.place,
      printed: part.printed,
      plan: part.plan,
      gone: false,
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
      after: after && asked[after - 1] ? idOf(asked[after - 1]!) : null,
    })),
    ...(before?.groups && { groups: before.groups }),
    calls: { join_parts: calls },
  };
}

/**
 * The parts with questions that still need a topic, and which these are: all
 * of an exam or a sheet, and of a lecture those that stand in none of its
 * topics, such as a self-test at its end.
 */
export const questionsToPlace = ({
  parts,
  questions,
}: Pick<CourseMap, "parts" | "questions">): Array<{
  part: Part;
  questions: string[];
}> =>
  parts
    .map((part) => ({
      part,
      questions: questions
        .filter(({ part: id, topic }) => id === part.id && topic === null)
        .map(({ id }) => id),
    }))
    .filter((each) => each.questions.length > 0);

const questionLine = ({ label, asks }: Question, index: number) =>
  `${index + 1}. ${label}: ${asks}`;

/** What the call that places the questions of one part is sent before it. */
export const topicsText = ({ topics, announced }: CourseMap): string =>
  [
    "TOPICS",
    ...topics.map((topic, index) => `${index + 1}. ${topicLine(topic)}`),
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
      // An exam whose file is gone has no questions here (`withGoneExams`).
      solves: [
        ...new Set([
          ...(part.solves ?? []),
          ...solved
            .filter((each) => each.part === part.id)
            .flatMap((each) => each.solutions.map(({ question }) => question))
            .filter((id) => !map.questions.some((each) => each.id === id)),
        ]),
      ],
      calls: {
        ...part.calls,
        ...(placed.some((each) => each.part === part.id) && {
          place_questions: callsOf(part.id, placed),
        }),
        ...(solved.some((each) => each.part === part.id) && {
          match_solutions: callsOf(part.id, solved),
        }),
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

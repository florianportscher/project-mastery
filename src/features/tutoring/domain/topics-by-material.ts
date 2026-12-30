import {
  isInPlace,
  type CourseMap,
  type Part,
  type Place,
  type Question,
  type SourceDocument,
  type Topic,
} from "@/features/tutoring/domain/course-map";
import type { Passage } from "@/features/tutoring/domain/passages";

/** What became of passages that follow each other. */
type Row = { place: Place } & (
  | { kind: "topic"; topic: Topic }
  /** In no topic, and why. */
  | { kind: "aside"; why: string }
  | {
      kind: "question";
      question: Question;
      topic: Topic | null;
      /** The announced lecture that will teach it. */
      announced: string | null;
    }
  | { kind: "solution"; of: Question[] }
);
type MaterialRow = Row & { passages: Passage[] };

/** A Material from its first page to its last, part by part. */
export type MaterialTopics = SourceDocument & {
  parts: Array<{ part: Part; rows: MaterialRow[] }>;
};

/** Each Material with its parts, and the topic of all that stands in them. */
export function topicsByMaterial(
  { documents, parts, topics, questions, announced }: CourseMap,
  passages: readonly Passage[],
): MaterialTopics[] {
  const rows: Row[] = [
    ...topics.flatMap((topic) =>
      topic.places.map((place) => ({ kind: "topic" as const, place, topic })),
    ),
    ...parts.flatMap(({ aside }) =>
      aside.map((each) => ({ kind: "aside" as const, ...each })),
    ),
    ...questions.map((question) => ({
      kind: "question" as const,
      place: question.place,
      question,
      topic: topics.find(({ id }) => id === question.topic) ?? null,
      announced:
        announced.find(({ id }) => id === question.announced)?.title ?? null,
    })),
    ...solutionRows(questions),
  ];
  return documents.map((document) => ({
    ...document,
    parts: parts
      .filter(({ place }) => place.document === document.id)
      .toSorted((a, b) => a.place.from - b.place.from)
      .map((part) => ({
        part,
        rows: rows
          .filter(({ place }) =>
            isInPlace(part.place, {
              document: place.document,
              number: place.from,
            }),
          )
          .toSorted((a, b) => a.place.from - b.place.from)
          .map((row) => ({
            ...row,
            passages: passages.filter((each) => isInPlace(row.place, each)),
          })),
      })),
  }));
}

/** One row for each printed solution, with all questions it answers. */
function solutionRows(questions: readonly Question[]): Row[] {
  const solved = questions.flatMap((question) =>
    question.solutions.map((place) => ({ place, question })),
  );
  return [
    ...Map.groupBy(solved, ({ place }) => `${place.document} ${place.from}`),
  ].map(([, own]) => ({
    kind: "solution",
    place: own[0]!.place,
    of: own.map(({ question }) => question),
  }));
}

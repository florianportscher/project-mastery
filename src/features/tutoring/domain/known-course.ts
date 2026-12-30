import {
  isInPlace,
  isWithin,
  type CourseMap,
  type Question,
} from "@/features/tutoring/domain/course-map";
import type { FilePart } from "@/features/tutoring/domain/file-parts";
import {
  joinedCourse,
  type Numbers,
} from "@/features/tutoring/domain/joined-course";

/**
 * What a preparation takes over from the one before it. The stored map is the
 * truth about every Material that is still there: nothing asks about that
 * again, and its parts and topics keep their ids, with all that a Student did
 * under them.
 */

const highest = (ids: ReadonlyArray<{ id: string }>) =>
  Math.max(0, ...ids.map(({ id }) => Number(id.slice(1))));

/** The highest number of each kind of id that the Course has given so far. */
export const lastNumbers = (map: CourseMap | null): Numbers =>
  map === null
    ? { documents: 0, parts: 0, topics: 0 }
    : {
        documents: Math.max(map.last?.documents ?? 0, highest(map.documents)),
        parts: Math.max(map.last?.parts ?? 0, highest(map.parts)),
        topics: Math.max(map.last?.topics ?? 0, highest(map.topics)),
      };

/** The parts of the Materials that are there, as if they were just read. */
export const knownParts = ({ parts, topics, questions }: CourseMap) =>
  parts
    .filter(({ gone }) => !gone)
    .map((part): FilePart => ({
      ...part,
      topics: topics.flatMap((topic) => {
        const places = topic.places.filter((place) =>
          isWithin(place, part.place),
        );
        return places.length > 0 ? [{ ...topic, places }] : [];
      }),
      questions: questions
        .filter((question) => question.part === part.id)
        .map((question) => ({
          ...question,
          // Those in other documents are looked for again.
          solutions: question.solutions.filter((place) =>
            isWithin(place, part.place),
          ),
        })),
    }));

/** What the Course had and these parts don't: its Material was deleted. */
export function missingParts(
  before: CourseMap,
  files: readonly FilePart[],
): FilePart[] {
  const known = new Set(
    files.flatMap(({ topics }) => topics.map(({ id }) => id)),
  );
  return before.parts
    .map((part) => ({
      ...part,
      topics: before.topics
        .filter(({ id, part: own }) => own === part.id && !known.has(id))
        .map((topic) => ({ ...topic, places: [] })),
      questions: [],
    }))
    .filter(({ topics }) => topics.length > 0);
}

/**
 * The map with everything from before that must not disappear: topics the
 * Student has `begun`, and old exams they keep for the end, so that one that
 * is uploaded again is still kept.
 */
export function withWork(
  map: CourseMap,
  before: CourseMap,
  { begun, kept }: { begun: ReadonlySet<string>; kept: readonly string[] },
): CourseMap {
  const lost = before.topics.filter(
    ({ id }) => begun.has(id) && !map.topics.some((topic) => topic.id === id),
  );
  const gone = before.parts
    .filter(
      ({ id }) =>
        !map.parts.some((part) => part.id === id) &&
        (kept.includes(id) || lost.some(({ part }) => part === id)),
    )
    .map((part) => ({ ...part, gone: true }));
  const parts = [
    // A collection that prints a kept exam stays closed without its file.
    ...map.parts.map((part) => ({
      ...part,
      copies: [
        ...new Set([
          ...part.copies,
          ...(
            before.parts.find(({ id }) => id === part.id)?.copies ?? []
          ).filter((copy) => gone.some(({ id }) => id === copy)),
        ]),
      ],
    })),
    ...gone,
  ];
  const position = new Map(parts.map(({ id }, index) => [id, index]));
  return {
    ...map,
    parts,
    topics: [
      ...map.topics,
      ...lost.map((topic) => ({ ...topic, places: [] })),
    ].toSorted((a, b) => position.get(a.part)! - position.get(b.part)!),
  };
}

/**
 * The Course after the topics of one part were changed, with the questions
 * whose topic is open again. Everything else stays as it is.
 */
export function withChangedPart(
  before: CourseMap,
  changed: FilePart,
): { course: CourseMap; open: string[] } {
  const files = knownParts(before).map((part) =>
    part.id === changed.id ? changed : part,
  );
  const { topics, last, parts } = joinedCourse(
    before.documents,
    files,
    { order: files.map((_, index) => index + 1), same: [], announced: [] },
    { before, calls: [], now: "" },
  );
  const isSame = (id: string) => {
    const [one, other] = [before.topics, topics].map((all) =>
      all.find((topic) => topic.id === id),
    );
    return JSON.stringify(one?.places) === JSON.stringify(other?.places);
  };
  const standsIn = ({ place }: Question) =>
    topics.find(({ places }) =>
      places.some((each) =>
        isInPlace(each, { document: place.document, number: place.from }),
      ),
    )?.id;
  const open = before.questions
    .filter(
      (question) =>
        question.topic !== null &&
        !standsIn(question) &&
        !isSame(question.topic),
    )
    .map(({ id }) => id);
  return {
    open,
    course: {
      ...before,
      last,
      topics,
      parts: before.parts.map((part) => {
        const now = parts.find(({ id }) => id === part.id);
        return now ? { ...part, aside: now.aside, calls: now.calls } : part;
      }),
      questions: before.questions.map((question) => ({
        ...question,
        topic:
          standsIn(question) ??
          (open.includes(question.id) ? null : question.topic),
      })),
    },
  };
}

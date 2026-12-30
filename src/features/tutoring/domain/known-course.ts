import {
  closedParts,
  isInPlace,
  isWithin,
  kindNow,
  solvedParts,
  type CourseMap,
  type Part,
  type Question,
} from "@/features/tutoring/domain/course-map";
import type { FilePart } from "@/features/tutoring/domain/file-parts";
import {
  joinedCourse,
  type Numbers,
} from "@/features/tutoring/domain/joined-course";
import { isSameSketch } from "@/features/tutoring/domain/phrases";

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

const without = <Item extends { id: string }>(
  items: readonly Item[],
  others: ReadonlyArray<{ id: string }>,
) => items.filter(({ id }) => !others.some((other) => other.id === id));

/**
 * The map in which an exam, a sheet or its solutions that were deleted and
 * came back under another title are the same part as before, by their text.
 */
function withKnownAgain(map: CourseMap, before: CourseMap): CourseMap {
  const free = without(before.parts, map.parts);
  const again = new Map<string, Part>();
  for (const { id, sketch } of without(map.parts, before.parts)) {
    const index = free.findIndex((part) => isSameSketch(part.sketch, sketch));
    if (index !== -1) again.set(id, free.splice(index, 1)[0]!);
  }
  const idOf = (id: string) => again.get(id)?.id ?? id;
  return {
    ...map,
    parts: map.parts.map((part) => ({
      ...part,
      id: idOf(part.id),
      kind: kindNow(again.get(part.id), part),
      copies: part.copies.map(idOf),
      repeats: part.repeats && idOf(part.repeats),
    })),
    topics: map.topics.map((topic) => ({ ...topic, part: idOf(topic.part) })),
    questions: map.questions.map((each) => ({
      ...each,
      part: idOf(each.part),
    })),
    announced: map.announced.map((each) => ({
      ...each,
      after: each.after && idOf(each.after),
    })),
  };
}

/**
 * The map with everything from before that must not disappear: topics the
 * Student has `begun`, and old exams they keep for the end, with whatever
 * prints their tasks or solutions. So nothing of a kept exam opens because a
 * file went, came back or was looked at once more.
 */
export function withWork(
  checked: CourseMap,
  before: CourseMap,
  { begun, kept }: { begun: ReadonlySet<string>; kept: readonly string[] },
): CourseMap {
  const map = withKnownAgain(checked, before);
  const lost = without(before.topics, map.topics).filter(({ id }) =>
    begun.has(id),
  );
  const closed = closedParts(before, kept);
  const gone = without(before.parts, map.parts)
    .filter(
      (part) =>
        closed.includes(part) || lost.some((topic) => topic.part === part.id),
    )
    .map((part) => ({
      ...part,
      solves: solvedParts(before, part),
      gone: true,
    }));
  const all = [...map.parts, ...gone];
  // What was found out once stays, also when a later look misses it.
  const parts = all.map((part) => {
    const was = before.parts.find(({ id }) => id === part.id);
    const known = (ids: readonly string[]) =>
      [...new Set(ids)].filter(
        (id) => id !== part.id && all.some((other) => other.id === id),
      );
    return {
      ...part,
      copies: known([...part.copies, ...(was?.copies ?? [])]),
      solves: known([
        ...solvedParts(map, part),
        ...(was ? solvedParts(before, was) : []),
      ]),
    };
  });
  const position = new Map(parts.map(({ id }, index) => [id, index]));
  return {
    ...map,
    parts,
    topics: [
      ...map.topics,
      ...lost.map((topic) => ({ ...topic, places: [] })),
    ].toSorted((a, b) => position.get(a.part)! - position.get(b.part)!),
    deleted: [
      ...(before.deleted ?? []),
      ...without(before.documents, map.documents).map(
        ({ id, materialId, name }) => ({
          materialId,
          name,
          parts: before.parts
            .filter(
              ({ kind, place }) => kind !== "teaching" && place.document === id,
            )
            .map(({ id: part, place: { pageFrom, pageTo } }) => ({
              id: part,
              pageFrom,
              pageTo,
            })),
        }),
      ),
    ],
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

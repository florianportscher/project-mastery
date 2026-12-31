import {
  closedParts,
  isInPlace,
  isWithin,
  kindNow,
  neededOf,
  solvedParts,
  type CourseMap,
  type Part,
  type Question,
} from "@/features/tutoring/domain/course-map";
import { plain, type FilePart } from "@/features/tutoring/domain/file-parts";
import {
  joinedCourse,
  type Numbers,
} from "@/features/tutoring/domain/joined-course";
import { sameSketch } from "@/features/tutoring/domain/phrases";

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
 * The map in which a part that was deleted and came back in another file is
 * the same one as before: by its text, and by its title only when one of the
 * two has no text to compare. Another exam may have the same title.
 */
export function withKnownAgain(map: CourseMap, before: CourseMap): CourseMap {
  const isSolutions = ({ kind }: Part) => kind === "solutions";
  const pairs = without(map.parts, before.parts).flatMap((part) =>
    without(before.parts, map.parts).map((was) => ({
      part,
      was,
      same:
        isSolutions(part) === isSolutions(was)
          ? sameSketch(was.sketch, part.sketch)
          : 0,
      isNamesake:
        !(was.sketch && part.sketch) &&
        was.kind === part.kind &&
        plain(was.title) === plain(part.title),
    })),
  );
  const again = new Map<string, Part>();
  for (const { part, was } of [
    ...pairs.filter(({ same }) => same > 0).toSorted((a, b) => b.same - a.same),
    ...pairs.filter(({ isNamesake }) => isNamesake),
  ]) {
    if (again.has(part.id) || [...again.values()].includes(was)) continue;
    again.set(part.id, was);
  }
  const idOf = (id: string) => again.get(id)?.id ?? id;
  return {
    ...map,
    parts: map.parts.map((part) => ({
      ...part,
      id: idOf(part.id),
      kind: kindNow(again.get(part.id), part),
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

const askedIn = ({ questions }: CourseMap, { id, asked }: Part) =>
  asked ??
  questions
    .filter(({ part }) => part === id)
    .map(({ label, asks }) => ({ label, asks }));

/**
 * The map to match solutions with: also with what the kept exams asked whose
 * file is gone. Each such question has the id of its exam.
 */
export function withGoneExams(
  map: CourseMap,
  before: CourseMap | null,
  kept: readonly string[],
): CourseMap {
  const gone = before
    ? without(before.parts, map.parts).filter(({ id }) => kept.includes(id))
    : [];
  return {
    ...map,
    parts: [...map.parts, ...gone],
    questions: [
      ...map.questions,
      ...gone.flatMap((part) =>
        askedIn(before!, part).map((each) => ({
          ...each,
          id: part.id,
          part: part.id,
          place: part.place,
          points: null,
          topic: null,
          announced: null,
          solutions: [],
        })),
      ),
    ],
  };
}

/**
 * The map with everything from before that must not disappear: topics the
 * Student has `begun`, and old exams they keep for the end, with whatever
 * prints their tasks or solutions. So nothing of a kept exam opens because a
 * file went, came back or was looked at once more.
 */
export function withWork(
  map: CourseMap,
  before: CourseMap,
  { begun, kept }: { begun: ReadonlySet<string>; kept: readonly string[] },
): CourseMap {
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
      ...(kept.includes(part.id) && { asked: askedIn(before, part) }),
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
      copies: known([
        ...part.copies,
        // A new version was compared with every file that is there.
        ...(was?.copies ?? []).filter(
          (id) =>
            was?.place.document === part.place.document ||
            gone.some((other) => other.id === id),
        ),
      ]),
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
    deleted: deletedNow(map, before),
  };
}

/** The Materials that are gone, with the pages of what they held. */
function deletedNow(map: CourseMap, before: CourseMap) {
  const now = without(before.documents, map.documents).map(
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
  );
  const moves = map.moves?.slice(before.moves?.length ?? 0) ?? [];
  return [...(before.deleted ?? []), ...now].flatMap((entry) => {
    const move = moves.find(({ from }) => from === entry.materialId);
    if (!move) return [entry];
    // Tasks and chapters go on with the new version, so only what that one
    // doesn't have any more has to be remembered, on the pages it is now.
    const document = map.documents.find(
      ({ materialId }) => materialId === move.to,
    );
    const page = (old: number) => move.pages[old - 1] ?? old;
    const parts = entry.parts
      .filter(
        ({ id }) =>
          !map.parts.some(
            (part) => part.id === id && part.place.document === document?.id,
          ),
      )
      .map(({ id, pageFrom, pageTo }) => ({
        id,
        pageFrom: page(pageFrom),
        pageTo: Math.max(page(pageFrom), page(pageTo)),
      }));
    return parts.length > 0 ? [{ ...entry, materialId: move.to, parts }] : [];
  });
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
  const { last, parts, ...now } = joinedCourse(
    before.documents,
    files,
    {
      order: files.map((_, index) => index + 1),
      same: [],
      announced: [],
      needs: [],
    },
    { before, calls: [], now: "" },
  );
  // What builds on what is asked again with the next update of the Course.
  const all = now.topics.map(({ id }) => id);
  const needsOf = (id: string) =>
    before.topics.find((topic) => topic.id === id)?.needs ?? [];
  const topics = now.topics.map((topic, index) => ({
    ...topic,
    needs: neededOf(topic.id, needsOf, { before: all.slice(0, index), all }),
  }));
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

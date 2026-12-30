import {
  isInPlace,
  type CourseMap,
  type Part,
} from "@/features/tutoring/domain/course-map";
import { passagesIn, placesOf } from "@/features/tutoring/domain/file-parts";
import type { Passage } from "@/features/tutoring/domain/passages";

/**
 * What code finds out about the exams, sheets and solutions of a finished map
 * by comparing it with the passages themselves.
 */

const HOLDS_TASKS: ReadonlyArray<Part["kind"]> = [
  "exam",
  "exercises",
  "solutions",
];

/** The parts whose passages `checkedMap` needs. */
export const partsToCheck = ({ parts }: Pick<CourseMap, "parts">): Part[] =>
  parts.filter(({ kind }) => HOLDS_TASKS.includes(kind));

/** Words in a row that count as one phrase. */
const PHRASE = 4;
/** Fewer say nothing: every exam has "Name, number, signature". */
const LEAST_PHRASES = 12;
/**
 * The share of the shorter text that both print. The same exam read twice has
 * nearly all, and one with other numbers in the same sentences far less.
 */
const SAME = 0.6;

/** The phrases of a part's tasks, without its solutions and its cover. */
function phrasesOf(passages: readonly Passage[]): Set<string> {
  const words = passages
    .filter(({ label }) => label !== "solution" && label !== "admin")
    .flatMap(
      ({ markdown }) => markdown.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [],
    );
  return new Set(
    words
      .slice(0, Math.max(0, words.length - PHRASE + 1))
      .map((_, index) => words.slice(index, index + PHRASE).join(" ")),
  );
}

function printSame(one: Set<string>, other: Set<string>): boolean {
  const least = Math.min(one.size, other.size);
  return least >= LEAST_PHRASES && one.intersection(other).size / least >= SAME;
}

/**
 * The map with the parts that print the same tasks, and with every passage of
 * an exam, a sheet or a document of solutions that nothing points to, so that
 * a forgotten task can be seen.
 */
export function checkedMap(
  map: CourseMap,
  passages: readonly Passage[],
): CourseMap {
  const own = new Map(
    partsToCheck(map).map((part) => [
      part.id,
      passagesIn(
        passages.filter(({ document }) => document === part.place.document),
        part.place,
      ),
    ]),
  );
  const phrases = new Map(
    [...own].map(([id, printed]) => [id, phrasesOf(printed)]),
  );
  const pointedTo = map.questions.flatMap(({ place, solutions }) => [
    place,
    ...solutions,
  ]);
  return {
    ...map,
    parts: map.parts.map((part) => {
      const printed = own.get(part.id);
      if (!printed) return part;
      const left = printed.filter(
        (passage) => !pointedTo.some((place) => isInPlace(place, passage)),
      );
      const why = ({ label }: Passage) =>
        label === "admin"
          ? "about the exam or the sheet"
          : part.kind === "solutions" || label === "solution"
            ? "solves no known question"
            : "no question was found here";
      return {
        ...part,
        copies: [...phrases]
          .filter(
            ([id, others]) =>
              id !== part.id && printSame(phrases.get(part.id)!, others),
          )
          .map(([id]) => id),
        aside: [...Map.groupBy(left, why)]
          .flatMap(([reason, some]) =>
            placesOf(some).map((place) => ({ place, why: reason })),
          )
          .toSorted((a, b) => a.place.from - b.place.from),
      };
    }),
  };
}

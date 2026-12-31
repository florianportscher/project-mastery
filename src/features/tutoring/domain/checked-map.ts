import {
  isInPlace,
  type CourseMap,
  type Part,
} from "@/features/tutoring/domain/course-map";
import { withKnownAgain } from "@/features/tutoring/domain/known-course";
import { passagesIn, placesOf } from "@/features/tutoring/domain/file-parts";
import type { Passage } from "@/features/tutoring/domain/passages";
import {
  phrasesOf,
  printsSketched,
  sketchOf,
} from "@/features/tutoring/domain/phrases";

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
  parts.filter(({ kind, gone }) => HOLDS_TASKS.includes(kind) && !gone);

/** Fewer say nothing: every exam has "Name, number, signature". */
const LEAST_PHRASES = 12;
/**
 * The share of the shorter text that both print. The same exam read twice has
 * nearly all, and one with other numbers in the same sentences far less.
 */
const SAME = 0.6;

/** The phrases of a part's tasks, without its solutions and its cover. */
const taskPhrases = (passages: readonly Passage[]) =>
  phrasesOf(
    passages.filter(({ label }) => label !== "solution" && label !== "admin"),
  );

/** By its tasks, or by all it prints when it has none. */
const sketchOfPart = (passages: readonly Passage[]) =>
  sketchOf(taskPhrases(passages)) ||
  sketchOf(phrasesOf(passages.filter(({ label }) => label !== "admin")));

/** How much of the shorter and of the longer text the other one prints too. */
function shared(one: Set<string>, other: Set<string>) {
  const [least, most] = [one.size, other.size].toSorted((a, b) => a - b) as [
    number,
    number,
  ];
  if (least < LEAST_PHRASES) return { isIn: false, isSame: false };
  const both = one.intersection(other).size;
  return { isIn: both / least >= SAME, isSame: both / most >= SAME };
}

/**
 * The map with the parts that print the same tasks: an exam in a collection
 * of exams is closed with it, but only one that is the same as a whole counts
 * no second time. What came back since `before` is the same part again, and
 * one that prints a part that is gone names it too. And with every passage of an exam, a sheet or a document of
 * solutions that nothing points to, so that a forgotten task can be seen.
 */
export function checkedMap(
  found: CourseMap,
  passages: readonly Passage[],
  before: CourseMap | null = null,
): CourseMap {
  const printedIn = ({ place }: Part) =>
    passagesIn(
      passages.filter(({ document }) => document === place.document),
      place,
    );
  const toCheck = partsToCheck(found);
  const sketched = {
    ...found,
    parts: found.parts.map((part) =>
      toCheck.includes(part)
        ? { ...part, sketch: sketchOfPart(printedIn(part)) }
        : part,
    ),
  };
  const map = before ? withKnownAgain(sketched, before) : sketched;
  const gone = (before?.parts ?? []).filter(
    ({ id }) => !map.parts.some((part) => part.id === id),
  );
  const own = new Map(
    partsToCheck(map).map((part) => [part.id, printedIn(part)]),
  );
  const phrases = new Map(
    [...own].map(([id, printed]) => [id, taskPhrases(printed)]),
  );
  const compared = (id: string, other: string) =>
    shared(phrases.get(id)!, phrases.get(other)!);
  const exams: string[] = [];
  const repeats = new Map<string, string>();
  // The one that was there first stays the one that the plan can name.
  const inOrder = partsToCheck(map).toSorted(
    (a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)),
  );
  for (const { id, kind } of inOrder) {
    if (kind !== "exam") continue;
    const same = exams.find((exam) => compared(id, exam).isSame);
    if (same) repeats.set(id, same);
    else exams.push(id);
  }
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
        copies: [
          ...[...own.keys()].filter(
            (id) => id !== part.id && compared(part.id, id).isIn,
          ),
          ...gone
            .filter(({ sketch }) =>
              printsSketched(phrases.get(part.id)!, sketch, SAME),
            )
            .map(({ id }) => id),
        ],
        repeats: repeats.get(part.id) ?? null,
        aside: [...Map.groupBy(left, why)]
          .flatMap(([reason, some]) =>
            placesOf(some).map((place) => ({ place, why: reason })),
          )
          .toSorted((a, b) => a.place.from - b.place.from),
      };
    }),
  };
}

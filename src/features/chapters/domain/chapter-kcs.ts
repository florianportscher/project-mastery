/**
 * How much goes into a chapter (docs/tutoring-technical-design.md, "How much
 * goes into it"): the first KC of the plan without a chapter, then those
 * that share a Topic, an Exercise or a Prerequisite with it, in plan order.
 * What the quick questions show sets how many.
 */

export type ChapterKcsInput = {
  /** The plan's order of the KCs still to learn. */
  order: readonly string[];
  /** KCs that already have a chapter. */
  taught: ReadonlySet<string>;
  /** Each Topic's KCs. */
  topics: ReadonlyArray<readonly string[]>;
  /** Each Exercise's KCs. */
  exercises: ReadonlyArray<readonly string[]>;
  /** `from` must be learned before `to`. */
  prerequisites: ReadonlyArray<{ from: string; to: string }>;
};

/** What the quick questions and earlier results show about the next KCs. */
export type Knowledge =
  /** Direct Prerequisites the Student lacks, which come first. */
  | { kind: "missing"; prerequisites: readonly string[] }
  | { kind: "nothing-special" }
  | { kind: "part" }
  /** No chapter, only a task; if that goes wrong, "nothing-special". */
  | { kind: "can-do" };

/** The most KCs a chapter takes, by what the quick questions show. */
export const CHAPTER_SIZE = {
  missing: 2,
  "nothing-special": 4,
  part: 4,
  "can-do": 0,
};

/** The next KCs, the first without a chapter and its related ones, up to `most`. */
function nextKcs(input: ChapterKcsInput, most: number): string[] {
  const open = input.order.filter((id) => !input.taught.has(id));
  const first = open[0];
  if (first === undefined || most === 0) return [];
  const groups = [
    ...input.topics,
    ...input.exercises,
    ...input.prerequisites.map(({ from, to }) => [from, to]),
  ];
  const needs = (id: string) =>
    input.prerequisites.filter((p) => p.to === id).map((p) => p.from);
  const firstNeeds = new Set(needs(first));
  const related = (id: string) =>
    groups.some((group) => group.includes(first) && group.includes(id)) ||
    needs(id).some((need) => firstNeeds.has(need));
  return [first, ...open.slice(1).filter(related)].slice(0, most);
}

/** The KCs of the next chapter, in plan order; none when only a task comes. */
export function chapterKcs(
  input: ChapterKcsInput,
  knowledge: Knowledge,
): string[] {
  if (knowledge.kind !== "missing")
    return nextKcs(input, CHAPTER_SIZE[knowledge.kind]);
  const missing = new Set(knowledge.prerequisites);
  const basics = input.order.filter(
    (id) => missing.has(id) && !input.taught.has(id),
  );
  return [...basics, ...nextKcs(input, CHAPTER_SIZE.missing)]
    .filter((id, index, all) => all.indexOf(id) === index)
    .slice(0, CHAPTER_SIZE.missing);
}

/**
 * What the quick questions ask about: the next KCs, as many as a chapter
 * can hold, and the direct Prerequisites they build on.
 */
export function quickQuestionKcs(input: ChapterKcsInput): {
  next: string[];
  basics: string[];
} {
  const next = nextKcs(input, CHAPTER_SIZE.part);
  const basics = input.prerequisites
    .filter(({ from, to }) => next.includes(to) && !next.includes(from))
    .map(({ from }) => from)
    .filter((id, index, all) => all.indexOf(id) === index);
  return { next, basics };
}

/** One answered quick question: the KCs it asks about and whether it was right. */
export type QuickAnswer = { kcIds: readonly string[]; right: boolean };

/**
 * What the quick questions show, or the Student's own rating instead: a
 * wrong answer about a basic is a missing Prerequisite, all right is "can
 * do", some right is "knows part". "I don't know" counts as wrong.
 */
export function knowledgeFrom({
  rating,
  answers,
  next,
}: {
  rating: "new" | "seen" | "can_do" | null;
  answers: readonly QuickAnswer[];
  next: readonly string[];
}): Knowledge {
  if (rating === "new") return { kind: "nothing-special" };
  if (rating === "seen") return { kind: "part" };
  if (rating === "can_do") return { kind: "can-do" };
  const missing = answers
    .filter((answer) => !answer.right)
    .flatMap((answer) => answer.kcIds.filter((id) => !next.includes(id)));
  if (missing.length > 0) return { kind: "missing", prerequisites: missing };
  const right = answers.filter((answer) => answer.right).length;
  if (right === 0) return { kind: "nothing-special" };
  return right === answers.length ? { kind: "can-do" } : { kind: "part" };
}

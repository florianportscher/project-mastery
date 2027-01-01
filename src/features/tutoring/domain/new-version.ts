import {
  placesOf,
  passagesIn,
  plain,
  type FilePart,
  type FileTopic,
} from "@/features/tutoring/domain/file-parts";
import { kindNow, type Move } from "@/features/tutoring/domain/course-map";
import type { Passage } from "@/features/tutoring/domain/passages";
import { taskOf } from "@/features/tutoring/domain/exercise-groups";
import { phrasesOf } from "@/features/tutoring/domain/phrases";

/**
 * What goes on when a Material gets a new version, or a part of it new
 * topics: which new topic is which old one, what in it is new, and on which
 * page it stands now. Code finds it by the text that both have in common.
 */

/** The share of the shorter one that two topics or parts have in common. */
const LEAST_SHARE = 0.3;

/**
 * Which of the earlier ones each later one goes on with: those with the most
 * in common, each only once. One that the Student has `begun` comes first,
 * because what they did hangs on it.
 */
function continued<Earlier, Later>(
  earlier: ReadonlyArray<{ item: Earlier; holds: Set<unknown> }>,
  later: ReadonlyArray<{ item: Later; holds: Set<unknown> }>,
  isBegun: (item: Earlier) => boolean = () => false,
): Map<Later, Earlier> {
  const pairs = earlier
    .flatMap((one) =>
      later.map((other) => ({
        earlier: one.item,
        later: other.item,
        both: one.holds.intersection(other.holds).size,
        least: Math.min(one.holds.size, other.holds.size),
      })),
    )
    .filter(({ both, least }) => both > 0 && both / least >= LEAST_SHARE)
    .toSorted(
      (a, b) =>
        Number(isBegun(b.earlier)) - Number(isBegun(a.earlier)) ||
        b.both - a.both,
    );
  const found = new Map<Later, Earlier>();
  const taken = new Set<Earlier>();
  for (const pair of pairs) {
    if (found.has(pair.later) || taken.has(pair.earlier)) continue;
    found.set(pair.later, pair.earlier);
    taken.add(pair.earlier);
  }
  return found;
}

const passagesOfTopic = ({ places }: FileTopic, all: readonly Passage[]) =>
  places.flatMap((place) => passagesIn(all, place));

/** New topics of the same passages, with the ids of those they go on with. */
export function withTopicIds(
  before: readonly FileTopic[],
  topics: readonly FileTopic[],
  begun: ReadonlySet<string>,
): FileTopic[] {
  const holding = (all: readonly FileTopic[]) =>
    all.map((item) => ({
      item,
      holds: new Set(
        item.places.flatMap(({ from, to }) =>
          Array.from({ length: to - from + 1 }, (_, index) => from + index),
        ),
      ),
    }));
  const same = continued(holding(before), holding(topics), ({ id }) =>
    begun.has(id ?? ""),
  );
  return topics.map((topic) => ({ ...topic, id: same.get(topic)?.id }));
}

type Version = { parts: readonly FilePart[]; passages: readonly Passage[] };

/** A passage that is too short to say whether it was there before. */
const LEAST_PHRASES = 12;

type FileQuestion = FilePart["questions"][number];

/**
 * The group of each question whose task the old version had too. What it
 * counts is measured anew, because the numbers in it may be others.
 */
function knownGroups(old: Version, version: Version) {
  const tasksIn = ({ parts, passages }: Version) =>
    [
      ...Map.groupBy(
        parts.flatMap(({ questions }) => questions),
        taskOf,
      ).values(),
    ].map((item) => ({
      item,
      // Of two tasks in one passage, what each one asks tells them apart.
      holds: phrasesOf([
        ...passagesIn(passages, item[0]!.place),
        ...item.map(({ asks }) => ({ markdown: asks })),
      ]),
    }));
  const same = continued(tasksIn(old), tasksIn(version));
  return new Map<FileQuestion, string | undefined>(
    [...same].flatMap(([later, earlier]) =>
      later.map((question) => [question, earlier[0]!.group] as const),
    ),
  );
}

/**
 * The parts of a new version, with the ids of the old one's. In a topic that
 * goes on, the passages that the old version didn't have are marked as added.
 * An exercise that goes on keeps its group.
 */
export function newVersion(
  old: Version,
  { parts, passages }: Version,
  { begun, now }: { begun: ReadonlySet<string>; now: string },
): FilePart[] {
  const samePart = new Map<FilePart, FilePart>();
  const holding = ({ parts: all, passages: from }: Version) =>
    all.map((item) => ({
      item,
      // Two exams may have the same cover.
      holds: phrasesOf(
        passagesIn(from, item.place).filter(({ label }) => label !== "admin"),
      ),
    }));
  const [was, is] = [holding(old), holding({ parts, passages })];
  /** Those of a kind that have no counterpart yet. */
  const left = (kind?: FilePart["kind"]) => {
    const isLeft = ({ item }: { item: FilePart }) =>
      (!kind || item.kind === kind) &&
      !samePart.has(item) &&
      ![...samePart.values()].includes(item);
    return [was.filter(isLeft), is.filter(isLeft)] as const;
  };
  const match = (kind?: FilePart["kind"]) => {
    for (const [later, earlier] of continued(...left(kind))) {
      samePart.set(later, earlier);
    }
  };
  for (const kind of new Set(parts.map((part) => part.kind))) {
    match(kind);
    // Too little text to compare, such as an exam that is only pictures, or
    // a bad scan of the only one in the file. Of several, one that has nothing
    // in common with the others is another one.
    const isOnly = [was, is].every(
      (all) => all.filter(({ item }) => item.kind === kind).length === 1,
    );
    const isShort = ({ holds }: { holds: Set<string> }) =>
      kind === "teaching" || isOnly || holds.size < LEAST_PHRASES;
    for (const one of left(kind)[1]) {
      const { item } = one;
      const [all, later] = left(kind);
      const earlier = all.filter((other) => isShort(one) || isShort(other));
      const twin =
        earlier.find((one) => plain(one.item.title) === plain(item.title)) ??
        (earlier.length === 1 && later.length === 1 ? earlier[0] : undefined);
      if (twin) samePart.set(item, twin.item);
    }
  }
  // An exam may be taken for a sheet the second time.
  match();

  /** One that is taught in several parts is there once, with all it holds. */
  const topicsIn = ({ parts: all, passages: from }: Version) => {
    const found: Array<{ item: FileTopic; holds: Set<string> }> = [];
    for (const item of all.flatMap(({ topics }) => topics)) {
      const holds = phrasesOf(passagesOfTopic(item, from));
      const twin = found.find((one) => item.id && one.item.id === item.id);
      if (twin) twin.holds = twin.holds.union(holds);
      else found.push({ item, holds });
    }
    return found;
  };
  const sameTopic = continued(
    topicsIn(old),
    topicsIn({ parts, passages }),
    ({ id }) => begun.has(id ?? ""),
  );
  const known = phrasesOf(old.passages);
  const isNew = (passage: Passage) => {
    const own = phrasesOf([passage]);
    return (
      own.size >= LEAST_PHRASES &&
      own.intersection(known).size / own.size < LEAST_SHARE
    );
  };
  const groupOf = knownGroups(old, { parts, passages });
  return parts.map((part) => ({
    ...part,
    questions: part.questions.map((question) => {
      const group = groupOf.get(question);
      return group ? { ...question, group } : question;
    }),
    id: samePart.get(part)?.id,
    kind:
      part.topics.length === 0 ? kindNow(samePart.get(part), part) : part.kind,
    topics: part.topics.map((topic) => {
      const before = sameTopic.get(topic);
      if (!before) return topic;
      const own = passagesOfTopic(topic, passages);
      return {
        ...topic,
        id: before.id,
        places: [
          ...placesOf(own.filter((passage) => !isNew(passage))),
          ...placesOf(own.filter(isNew)).map((place) => ({
            ...place,
            added: now,
          })),
        ].toSorted((a, b) => a.from - b.from),
      };
    }),
  }));
}

/**
 * On which page of the new version each page of the old one stands. One with
 * nothing in common follows the page before it.
 */
export function pagesNow(
  old: readonly Passage[],
  passages: readonly Passage[],
): number[] {
  const holders = new Map<string, Passage[]>();
  for (const passage of passages) {
    for (const phrase of phrasesOf([passage])) {
      holders.set(phrase, [...(holders.get(phrase) ?? []), passage]);
    }
  }
  const best = new Map<number, { page: number; both: number }>();
  for (const passage of old) {
    const counts = new Map<Passage, number>();
    const phrases = phrasesOf([passage]);
    for (const phrase of phrases) {
      for (const holder of holders.get(phrase) ?? []) {
        counts.set(holder, (counts.get(holder) ?? 0) + 1);
      }
    }
    const [found, both] = [...counts].toSorted((a, b) => b[1] - a[1])[0] ?? [];
    if (!found || !both || both / phrases.size < LEAST_SHARE) continue;
    for (let page = passage.pageFrom; page <= passage.pageTo; page++) {
      if ((best.get(page)?.both ?? 0) >= both) continue;
      const now = found.pageFrom + page - passage.pageFrom;
      best.set(page, { page: Math.min(now, found.pageTo), both });
    }
  }
  const count = (all: readonly Passage[]) =>
    Math.max(1, ...all.map(({ pageTo }) => pageTo));
  const pages: number[] = [];
  let moved = 0;
  for (let page = 1; page <= count(old); page++) {
    const now = best.get(page)?.page;
    if (now !== undefined) moved = now - page;
    pages.push(Math.min(Math.max(1, page + moved), count(passages)));
  }
  return pages;
}

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * A text that names pages of documents, such as "Script p. 5-7", after these
 * moves. `names` are all documents, so that "Old Script p. 5" isn't taken for
 * one of "Script".
 */
export function withPagesNow(
  text: string,
  moves: readonly Move[],
  names: readonly string[],
): string {
  return moves.reduce((before, { name, pages }) => {
    const longestFirst = [...new Set([...names, name])].toSorted(
      (a, b) => b.length - a.length,
    );
    const now = (page: string) => pages[Number(page) - 1] ?? Number(page);
    return before.replace(
      new RegExp(
        `(?<![\\p{L}\\d])(${longestFirst.map(escaped).join("|")})([ \\t]+pp?\\.[ \\t]*)(\\d+)(?:-(\\d+))?`,
        "gu",
      ),
      (all, found: string, between: string, first: string, last?: string) =>
        found === name
          ? `${name}${between}${now(first)}${last ? `-${Math.max(now(first), now(last))}` : ""}`
          : all,
    );
  }, text);
}

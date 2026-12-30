import {
  placesOf,
  passagesIn,
  plain,
  type FilePart,
  type FileTopic,
} from "@/features/tutoring/domain/file-parts";
import type { Passage } from "@/features/tutoring/domain/passages";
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

/**
 * The parts of a new version, with the ids of the old one's. In a topic that
 * goes on, the passages that the old version didn't have are marked as added.
 */
export function newVersion(
  old: Version,
  { parts, passages }: Version,
  { begun, now }: { begun: ReadonlySet<string>; now: string },
): FilePart[] {
  const samePart = new Map<FilePart, FilePart>();
  for (const kind of new Set(parts.map((part) => part.kind))) {
    const holding = ({ parts: all, passages: from }: Version) =>
      all
        .filter((item) => item.kind === kind)
        .map((item) => ({
          item,
          holds: phrasesOf(passagesIn(from, item.place)),
        }));
    const [was, is] = [holding(old), holding({ parts, passages })];
    for (const [later, earlier] of continued(was, is)) {
      samePart.set(later, earlier);
    }
    // Too little text to compare, such as an exam that is only pictures.
    for (const { item } of is) {
      if (samePart.has(item)) continue;
      const twin = was.find(
        (one) =>
          ![...samePart.values()].includes(one.item) &&
          (plain(one.item.title) === plain(item.title) ||
            (was.length === 1 && is.length === 1)),
      );
      if (twin) samePart.set(item, twin.item);
    }
  }

  const topicsIn = ({ parts: all, passages: from }: Version) =>
    all.flatMap(({ topics }) =>
      topics.map((item) => ({
        item,
        holds: phrasesOf(passagesOfTopic(item, from)),
      })),
    );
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
  return parts.map((part) => ({
    ...part,
    id: samePart.get(part)?.id,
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
): Map<number, number> {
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
  const pages = new Map<number, number>();
  let moved = 0;
  for (let page = 1; page <= count(old); page++) {
    const now = best.get(page)?.page;
    if (now !== undefined) moved = now - page;
    pages.set(page, Math.min(Math.max(1, page + moved), count(passages)));
  }
  return pages;
}

/** A text that names pages of a document, such as "Script p. 5-7", as now. */
export function withPagesNow(
  text: string,
  { from, to }: { from: string; to: string },
  pages: ReadonlyMap<number, number>,
): string {
  const name = from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const now = (page: string) => pages.get(Number(page)) ?? Number(page);
  return text.replace(
    new RegExp(
      `(?<![\\p{L}\\d])${name}([ \\t]+pp?\\.[ \\t]*)(\\d+)(?:-(\\d+))?`,
      "gu",
    ),
    (_, between: string, first: string, last?: string) =>
      `${to}${between}${now(first)}${last ? `-${Math.max(now(first), now(last))}` : ""}`,
  );
}

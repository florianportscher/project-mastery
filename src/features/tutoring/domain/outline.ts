import { z } from "zod";

/**
 * What the Materials of a Course hold, listed once: every section, every
 * task and every fact about the exam. The map of topics is made from this
 * list and never from the pages, so it has to be detailed.
 */

const documentSchema = z.object({
  /** D1, D2, … in the order of the Course. */
  id: z.string(),
  materialId: z.string(),
  name: z.string(),
});

const taskPartSchema = z.object({
  /** As printed, such as (a). */
  label: z.string(),
  points: z.number().nullable(),
  asks: z.string(),
});

const entrySchema = z.object({
  /** S1, S2, … for sections and T1, T2, … for tasks. */
  id: z.string(),
  type: z.enum(["section", "task"]),
  document: z.string(),
  title: z.string(),
  pageFrom: z.number(),
  pageTo: z.number(),
  kind: z.enum(["lecture", "solution", "information", "exercise", "exam"]),
  /** Of a section its ideas, of a task what it asks for. */
  about: z.string(),
  uses: z.string(),
  assumes: z.string(),
  points: z.number().nullable(),
  /** The questions of a task, one by one; none when it asks only one. */
  parts: z.array(taskPartSchema),
});

export const outlineSchema = z.object({
  documents: z.array(documentSchema),
  entries: z.array(entrySchema),
  facts: z.array(z.string()),
});

export type SourceDocument = z.infer<typeof documentSchema>;
export type Entry = z.infer<typeof entrySchema>;
export type Outline = z.infer<typeof outlineSchema>;

/** Some pages of one document, small enough to list in one call. */
export type Portion = { document: string; pageFrom: number; pageTo: number };

/** What one call listed of a portion. */
export type ListedPortion = {
  entries: Omit<Entry, "id" | "document">[];
  facts: string[];
};

export const PAGES_PER_PORTION = 20;

/** A new document starts a new part of the map once the last holds this much. */
const PART_FROM_CHARS = 12_000;
/** A document longer than this is mapped in several parts. */
const PART_MOST_CHARS = 45_000;
/** Of the listed text, so a small Course gets few topics. */
const CHARS_PER_TOPIC = 1_000;
/** What fits into a semester at 30 to 45 minutes each, however long the Materials. */
export const MOST_TOPICS = 80;
const TASK_GROUP_CHARS = 12_000;

/**
 * The pages of a document in portions and in reading order, by the pages its
 * chunks start on, in whatever order those come.
 */
export function portionsOf(
  document: string,
  startPages: readonly number[],
): Portion[] {
  const inOrder = startPages.toSorted((a, b) => a - b);
  const byPortion = Map.groupBy(inOrder, (page) =>
    Math.floor((page - 1) / PAGES_PER_PORTION),
  );
  return [...byPortion.values()].map((pages) => ({
    document,
    pageFrom: pages[0]!,
    pageTo: pages.at(-1)!,
  }));
}

const plain = (title: string) => title.trim().toLowerCase();

/**
 * The outline of the Course: the entries of all portions, numbered. A section
 * or task that runs over the border of two portions was listed twice and
 * becomes one entry; two that only share a title stay two.
 */
export function numberedOutline(
  documents: SourceDocument[],
  listed: ReadonlyArray<{ portion: Portion; list: ListedPortion }>,
): Outline {
  const entries: Entry[] = [];
  let sections = 0;
  let tasks = 0;
  for (const { portion, list } of listed) {
    for (const entry of list.entries) {
      const twin = entries.findLast(
        (other) =>
          other.document === portion.document &&
          other.type === entry.type &&
          other.pageTo < portion.pageFrom &&
          other.pageTo >= portion.pageFrom - 2 &&
          entry.pageFrom <= portion.pageFrom + 1 &&
          plain(other.title) === plain(entry.title),
      );
      if (twin) {
        twin.pageTo = Math.max(twin.pageTo, entry.pageTo);
        // The first half was one question without a label. What it is worth is
        // what the task's points leave over.
        if (twin.parts.length === 0 && entry.parts.length > 0 && twin.about) {
          twin.parts = [{ label: "", points: null, asks: twin.about }];
        }
        twin.about = `${twin.about}\n${entry.about}`.trim();
        twin.points ??= entry.points;
        twin.parts = [
          ...twin.parts,
          ...entry.parts.filter(
            ({ label }) =>
              !label || !twin.parts.some((part) => part.label === label),
          ),
        ];
        continue;
      }
      const id = entry.type === "section" ? `S${++sections}` : `T${++tasks}`;
      entries.push({ ...entry, id, document: portion.document });
    }
  }
  // Slides repeat the same fact lecture after lecture.
  const facts = new Map<string, string>();
  for (const { portion, list } of listed) {
    for (const fact of list.facts) {
      if (facts.has(plain(fact))) continue;
      const name = nameOf(documents, portion.document);
      facts.set(plain(fact), `${fact} (${name})`);
    }
  }
  return { documents, entries, facts: [...facts.values()] };
}

const nameOf = (documents: readonly SourceDocument[], id: string) =>
  documents.find((document) => document.id === id)?.name ?? id;

/** Whether an entry teaches or tests something, so that a topic must have it. */
export const needsPlace = (entry: Entry) => entry.kind !== "information";

/** A part of the Course that one call makes topics of. */
export type MapPart = {
  /** Ids of its sections. */
  sections: string[];
  /** The most topics it may give. */
  most: number;
};

/**
 * The sections in parts, in their order: a lecture or chapter that is a
 * document of its own is one part, a long script several. A Course without
 * sections, such as one with only an old exam, is one part without any, whose
 * topics come from the tasks.
 */
export function mapParts(outline: Outline): MapPart[] {
  const parts: Array<{ sections: string[]; chars: number; last: string }> = [];
  for (const entry of outline.entries) {
    if (!isTaught(entry)) continue;
    const chars = entryText(entry, outline).length;
    const part = parts.at(-1);
    if (
      !part ||
      part.chars + chars > PART_MOST_CHARS ||
      (part.last !== entry.document && part.chars >= PART_FROM_CHARS)
    ) {
      parts.push({ sections: [entry.id], chars, last: entry.document });
      continue;
    }
    part.sections.push(entry.id);
    part.chars += chars;
    part.last = entry.document;
  }
  if (parts.length === 0) return [{ sections: [], most: topicLimit(outline) }];
  const total = parts.reduce((sum, part) => sum + part.chars, 0);
  return parts.map(({ sections, chars }) => ({
    sections,
    most: Math.max(2, Math.round((topicLimit(outline) * chars) / total)),
  }));
}

/** Whether an entry explains the subject, so that a topic can be taught from it. */
export const isTaught = (entry: Entry) =>
  entry.type === "section" && entry.kind === "lecture";

/** The most topics of a Course: by how much it holds, and never more than fit. */
export function topicLimit(outline: Outline): number {
  const texts = (of: (entry: Entry) => boolean) =>
    outline.entries
      .filter(of)
      .reduce((sum, entry) => sum + entryText(entry, outline).length, 0);
  const chars = texts(isTaught) || texts(needsPlace);
  return Math.min(MOST_TOPICS, Math.max(3, Math.ceil(chars / CHARS_PER_TOPIC)));
}

/** One question of a task, the smallest thing that is worth points. */
export type Question = {
  /** T4.2 for the second part of T4, or T4 when it has no parts. */
  id: string;
  label: string;
  asks: string;
  points: number;
};

/**
 * The questions of a task. Points that only the whole task prints are spread
 * evenly over the parts without their own.
 */
export function questionsOf({
  id,
  about,
  points,
  parts,
}: Pick<Entry, "id" | "about" | "points" | "parts">): Question[] {
  if (parts.length === 0) {
    return [{ id, label: "", asks: about, points: points ?? 0 }];
  }
  const known = parts.reduce((sum, part) => sum + (part.points ?? 0), 0);
  const open = parts.filter((part) => part.points === null).length;
  const rest = open > 0 ? Math.max(0, (points ?? 0) - known) / open : 0;
  return parts.map((part, index) => ({
    id: `${id}.${index + 1}`,
    label: part.label,
    asks: part.asks,
    points: part.points ?? rest,
  }));
}

/** The ids a topic is named for: of a section its own, of a task its questions'. */
export const placeIds = (entry: Entry): string[] =>
  entry.type === "task" ? questionsOf(entry).map(({ id }) => id) : [entry.id];

/**
 * The tasks and printed solutions in groups for one call each, in order. A
 * task stays whole, because its parts often explain each other.
 */
export function taskGroups(outline: Outline): string[][] {
  const groups: Array<{ ids: string[]; chars: number }> = [];
  for (const entry of outline.entries) {
    if (entry.type !== "task" && entry.kind !== "solution") continue;
    const chars = entryText(entry, outline).length;
    const group = groups.at(-1);
    if (group && group.chars + chars <= TASK_GROUP_CHARS) {
      group.ids.push(entry.id);
      group.chars += chars;
    } else {
      groups.push({ ids: [entry.id], chars });
    }
  }
  return groups.map(({ ids }) => ids);
}

/** Ids of sections and questions that no topic took although they matter. */
export function unplacedIds(
  { entries }: Outline,
  topics: ReadonlyArray<{ sections: string[]; tasks: string[] }>,
): string[] {
  const placed = new Set(
    topics.flatMap((topic) => [...topic.sections, ...topic.tasks]),
  );
  return entries
    .filter(needsPlace)
    .flatMap(placeIds)
    .filter((id) => !placed.has(id));
}

/**
 * The other questions of the tasks that `unplaced` questions belong to. When
 * one question asks about a chapter that isn't there, the ones next to it
 * often do too.
 */
export function neighbourIds(
  { entries }: Pick<Outline, "entries">,
  unplaced: readonly string[],
): string[] {
  return entries
    .filter(({ type }) => type === "task")
    .map(placeIds)
    .filter((ids) => ids.some((id) => unplaced.includes(id)))
    .flatMap((ids) => ids.filter((id) => !unplaced.includes(id)));
}

/** An entry as the model reads it. */
export function entryText(entry: Entry, { documents }: Outline): string {
  const pages =
    entry.pageFrom === entry.pageTo
      ? `p. ${entry.pageFrom}`
      : `p. ${entry.pageFrom}-${entry.pageTo}`;
  const head = `${entry.id} ${entry.title} (${nameOf(documents, entry.document)} ${pages}, ${entry.kind}${entry.type === "task" ? `, points: ${entry.points ?? "-"}` : ""})`;
  const lines =
    entry.type === "section"
      ? [
          entry.about,
          `uses: ${entry.uses || "-"}`,
          `assumes: ${entry.assumes || "-"}`,
        ]
      : [
          `asks: ${entry.about || "-"}`,
          ...(entry.parts.length > 0 ? questionsOf(entry) : []).map(
            ({ id, label, asks, points }) =>
              `${id} ${label} (points: ${points || "-"}): ${asks}`,
          ),
        ];
  return [head, ...lines].join("\n");
}

/** The documents that hold tasks of an old exam, with their points. */
export function oldExams({ documents, entries }: Outline) {
  return documents.flatMap((document) => {
    const tasks = entries.filter(
      (entry) => entry.document === document.id && entry.kind === "exam",
    );
    if (tasks.length === 0) return [];
    const points = tasks.reduce((sum, task) => sum + (task.points ?? 0), 0);
    return [{ ...document, points }];
  });
}

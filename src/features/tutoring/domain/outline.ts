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
  parts: z.string(),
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

const PAGES_PER_PORTION = 20;
const PAGES_PER_MAP_PART = 25;

/** The pages of a document in portions, by the pages its chunks start on. */
export function portionsOf(
  document: string,
  startPages: readonly number[],
): Portion[] {
  const byPortion = Map.groupBy(startPages, (page) =>
    Math.floor((page - 1) / PAGES_PER_PORTION),
  );
  return [...byPortion.values()].map((pages) => ({
    document,
    pageFrom: Math.min(...pages),
    pageTo: Math.max(...pages),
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
        twin.about = `${twin.about}\n${entry.about}`.trim();
        twin.points ??= entry.points;
        continue;
      }
      const id = entry.type === "section" ? `S${++sections}` : `T${++tasks}`;
      entries.push({ ...entry, id, document: portion.document });
    }
  }
  const facts = listed.flatMap(({ portion, list }) =>
    list.facts.map(
      (fact) => `${fact} (${nameOf(documents, portion.document)})`,
    ),
  );
  return { documents, entries, facts };
}

const nameOf = (documents: readonly SourceDocument[], id: string) =>
  documents.find((document) => document.id === id)?.name ?? id;

const needsPlace = (entry: Entry) => entry.kind !== "information";

/**
 * The sections in parts of about 25 pages, in their order, as ids. A Course
 * without sections, such as one with only an old exam, is one empty part,
 * whose topics come from the tasks.
 */
export function mapParts({ entries }: Outline): string[][] {
  const parts: string[][] = [];
  let pages = 0;
  for (const entry of entries) {
    if (entry.type !== "section" || entry.kind !== "lecture") continue;
    const count = entry.pageTo - entry.pageFrom + 1;
    if (
      parts.length === 0 ||
      (pages + count > PAGES_PER_MAP_PART && pages >= PAGES_PER_MAP_PART / 2)
    ) {
      parts.push([]);
      pages = 0;
    }
    parts.at(-1)!.push(entry.id);
    pages += count;
  }
  return parts.length > 0 ? parts : [[]];
}

/** The entries every part of the map gets: an exam draws on all of them. */
export const sharedEntries = ({ entries }: Outline) =>
  entries.filter((entry) => entry.type === "task" || entry.kind === "solution");

/** The entries that no topic took although they teach or test something. */
export function unplacedEntries(
  { entries }: Outline,
  topics: ReadonlyArray<{ sections: string[]; tasks: string[] }>,
): Entry[] {
  const placed = new Set(
    topics.flatMap((topic) => [...topic.sections, ...topic.tasks]),
  );
  return entries.filter((entry) => needsPlace(entry) && !placed.has(entry.id));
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
      : [`parts: ${entry.parts || "-"}`, `asks: ${entry.about || "-"}`];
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

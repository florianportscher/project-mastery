import {
  type closedPages,
  weightOf,
  closedParts,
  isInPlace,
  openDocuments,
  placePages,
  type CourseMap,
  type Part,
  type Place,
  type SourceDocument,
  type Topic,
} from "@/features/tutoring/domain/course-map";

/**
 * The Materials as numbered passages, so that a model can choose what a
 * chapter rests on and code copies it word for word.
 */

export type Passage = {
  /** D2.14: the 14th passage of the document D2. */
  id: string;
  document: string;
  /** Its number in the document, from 1. */
  number: number;
  documentName: string;
  pageFrom: number;
  pageTo: number;
  heading: string | null;
  label: string;
  markdown: string;
};

/** A stored chunk of a Material. */
export type SourceChunk = {
  material_id: string;
  page_from: number;
  page_to: number;
  heading: string | null;
  label: string;
  markdown: string;
};

/** The chunks, in their order, as numbered passages of the documents. */
export function passagesOf(
  documents: readonly SourceDocument[],
  chunks: readonly SourceChunk[],
): Passage[] {
  return documents.flatMap(({ id, materialId, name }) =>
    chunks
      .filter((chunk) => chunk.material_id === materialId)
      .map((chunk, index) => ({
        id: `${id}.${index + 1}`,
        document: id,
        number: index + 1,
        documentName: name,
        pageFrom: chunk.page_from,
        pageTo: chunk.page_to,
        heading: chunk.heading,
        label: chunk.label,
        markdown: chunk.markdown,
      })),
  );
}

/**
 * The passages that are open while the Student keeps `kept` parts for the
 * end. In a document of solutions everything counts as one.
 */
export function openPassages(
  map: CourseMap,
  chunks: readonly SourceChunk[],
  kept: readonly string[],
): Passage[] {
  const closed = closedParts(map, kept);
  const isOf = (parts: CourseMap["parts"]) => (passage: Passage) =>
    parts.some(({ place }) => isInPlace(place, passage));
  const isClosed = isOf(closed);
  const isSolved = isOf(map.parts.filter(({ kind }) => kind === "solutions"));
  return passagesOf(map.documents, chunks)
    .filter((passage) => !isClosed(passage))
    .map((passage) =>
      isSolved(passage) ? { ...passage, label: "solution" } : passage,
    );
}

const isSolution = ({ label }: Passage) => label === "solution";
const isExercise = ({ label }: Passage) => label === "exercise";

/** The passages that stand in none of these parts. */
export const passagesOutside = (
  parts: readonly Part[],
  passages: readonly Passage[],
): Passage[] =>
  passages.filter(
    (passage) => !parts.some(({ place }) => isInPlace(place, passage)),
  );

/**
 * What the map names for a topic: its passages, and the tasks that test it,
 * first those that count most. `openers` are exercises in which there is
 * nothing to solve, such as a round of ideas: no task ever comes from them.
 */
export function passagesFor(
  { id, places }: Pick<Topic, "id" | "places">,
  map: Pick<CourseMap, "questions" | "groups">,
  passages: readonly Passage[],
) {
  const tasks = map.questions.filter(({ topic }) => topic === id);
  const within = (where: Place[]) => (passage: Passage) =>
    where.some((place) => isInPlace(place, passage));
  const isTaught = within(places);
  const isAsked = within(tasks.map(({ place }) => place));
  const weights = (["full", "little", "none"] as const).map((weight) =>
    within(
      tasks
        .filter((question) => weightOf(map, question) === weight)
        .map(({ place }) => place),
    ),
  );
  /** 0 for one that counts fully, 2 for one that is no task. */
  const rank = (passage: Passage) => {
    const first = weights.findIndex((isOf) => isOf(passage));
    // No question points to it, so nobody knows what it is worth.
    return first === -1 ? 1 : first;
  };
  const isAnswer = within(tasks.flatMap(({ solutions }) => solutions));
  // An exercise reaches from its first to its last passage, and what a slide
  // explains in between goes on being taught when nothing is to solve.
  const isExplained = (passage: Passage) =>
    rank(passage) === 2 &&
    isTaught(passage) &&
    !isExercise(passage) &&
    !tasks.some(
      ({ place }) =>
        place.document === passage.document && place.from === passage.number,
    );
  const isOwnTask = (passage: Passage) =>
    (isAsked(passage) && !isExplained(passage)) ||
    (isTaught(passage) && isExercise(passage));
  const own = passages
    .filter((each) => isOwnTask(each) && !isSolution(each))
    .toSorted((a, b) => rank(a) - rank(b));
  return {
    lecture: passages.filter(
      (each) => isTaught(each) && !isSolution(each) && !isOwnTask(each),
    ),
    exercises: own.filter((each) => rank(each) < 2),
    openers: own.filter((each) => rank(each) === 2),
    solutions: passages.filter(
      (each) => isSolution(each) && (isTaught(each) || isAnswer(each)),
    ),
  };
}

const MOST_CHARS = 60_000;

/**
 * Passages for a model, under the name and page of their document, up to a
 * length. With `ids`, each can be named in an answer.
 */
export function sheet(
  passages: readonly Passage[],
  { ids = false, most = MOST_CHARS } = {},
): string {
  const lines: string[] = [];
  let place = "";
  let length = 0;
  for (const passage of passages) {
    const here = `[${passage.documentName} ${placePages(passage)}]`;
    const text = `${ids ? `(${passage.id}) ` : ""}${passage.markdown.trim()}`;
    if (length + text.length > most) {
      lines.push("[The rest is left out here because of its length.]");
      break;
    }
    if (here !== place) lines.push(here);
    place = here;
    lines.push(text);
    length += text.length;
  }
  return lines.join("\n\n");
}

const PLACE = /^\[(.+) p\. (\d+)(?:-(\d+))?\]$/;

/** A `sheet` without what it holds of closed pages. */
export function withoutPages(
  text: string,
  closed: ReturnType<typeof closedPages>,
): string {
  const isClosed = (name: string, from: number, to: number) =>
    closed.some(
      (each) =>
        each.name === name && from <= each.pageTo && to >= each.pageFrom,
    );
  let isOut = false;
  return text
    .split("\n\n")
    .filter((part) => {
      const [, name, from, to] = PLACE.exec(part.split("\n").at(-1)!) ?? [];
      if (name) isOut = isClosed(name, Number(from), Number(to ?? from));
      return !isOut;
    })
    .join("\n\n");
}

const MOST_ORGANISATION_CHARS = 10_000;

/** What the lectures print about the Course and its exam, each text once. */
export function organisation(
  { parts }: Pick<CourseMap, "parts">,
  passages: readonly Passage[],
): string {
  const places = parts.flatMap(({ aside }) =>
    aside.filter(({ why }) => why === "organisation").map(({ place }) => place),
  );
  const own = passages.filter((passage) =>
    places.some((place) => isInPlace(place, passage)),
  );
  const seen = new Set<string>();
  const once = own.filter(({ markdown }) => {
    const text = markdown.replace(/\s+/g, " ").trim();
    return !seen.has(text) && seen.add(text);
  });
  return sheet(once, { most: MOST_ORGANISATION_CHARS });
}

/**
 * Every topic and every question of the open documents, one line each, but
 * for the parts that are set `aside`.
 */
export function contents(
  map: CourseMap,
  kept: readonly string[],
  aside: readonly Part[] = [],
): string {
  const left = [...closedParts(map, kept), ...aside];
  return openDocuments(map, kept)
    .flatMap(({ id, name }) => {
      const lines = map.parts
        .filter((part) => part.place.document === id && !left.includes(part))
        .toSorted((a, b) => a.place.from - b.place.from)
        .flatMap((part) => [
          `${id} ${placePages(part.place)} | ${part.title}`,
          ...map.topics.flatMap(({ title, places }) =>
            places
              .filter((place) => isWithinPart(place, part))
              .map((place) => `${id} ${placePages(place)} | ${title}`),
          ),
          ...map.questions
            .filter((question) => question.part === part.id)
            .map(
              (question) =>
                `${id} ${placePages(question.place)} | ${question.label}: ${question.asks} | ${weightOf(map, question) === "none" ? "to think about, no task" : "task"}`,
            ),
        ]);
      return lines.length > 0 ? [[`${id} = ${name}`, ...lines].join("\n")] : [];
    })
    .join("\n\n");
}

const isWithinPart = (place: Place, part: CourseMap["parts"][number]) =>
  isInPlace(part.place, { document: place.document, number: place.from });

const MOST_PAGES = 8;

/** What the tool `open` answers. Printed solutions stay closed unless asked for. */
export function openPages(
  passages: readonly Passage[],
  { document, from, to }: { document: string; from: number; to: number },
  { withSolutions = false } = {},
): string {
  const last = Math.min(Math.max(from, to), from + MOST_PAGES - 1);
  const found = passages.filter(
    (passage) =>
      passage.document === document &&
      passage.pageFrom <= last &&
      passage.pageTo >= from,
  );
  if (found.length === 0) {
    return `Nothing on ${document} p. ${from}-${last}. Take a document and pages from the list of contents.`;
  }
  const open = found.filter((passage) => withSolutions || !isSolution(passage));
  return [
    sheet(open, { ids: true }),
    ...(open.length < found.length
      ? ["Printed solutions on these pages stay closed."]
      : []),
    ...(last < to
      ? [`Only up to p. ${last}. Call it again for the rest.`]
      : []),
  ].join("\n\n");
}

const plain = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replaceAll("ß", "ss");

/** What the tool `search` answers: the passages with the most of the words. */
export function searchPassages(
  passages: readonly Passage[],
  query: string,
): string {
  const words = [
    ...new Set(
      plain(query)
        .split(/[^\p{L}\d]+/u)
        .filter((w) => w.length > 2),
    ),
  ].map((word) =>
    // Endings differ, above all in German.
    word.length > 6 ? word.slice(0, Math.max(5, word.length - 3)) : word,
  );
  if (words.length === 0) return "Give at least one word of three letters.";
  const texts = passages
    .filter((each) => !isSolution(each))
    .map((passage) => ({
      passage,
      text: plain(`${passage.heading ?? ""} ${passage.markdown}`),
    }));
  // A rare word says more than one that stands everywhere.
  const rarity = words.map((word) => {
    const count = texts.filter(({ text }) => text.includes(word)).length;
    return count > 0 ? Math.log(1 + texts.length / count) : 0;
  });
  const hits = texts
    .map(({ passage, text }) => ({
      passage,
      score: words.reduce(
        (sum, word, i) => sum + (text.includes(word) ? rarity[i]! : 0),
        0,
      ),
    }))
    .filter(({ score }) => score > 0)
    .toSorted((a, b) => b.score - a.score)
    .slice(0, 10);
  if (hits.length === 0) {
    return `Nothing for "${query}". Try a synonym in the language of the material. If that finds nothing either, the course doesn't cover it.`;
  }
  return hits
    .map(({ passage }) => {
      const text = passage.markdown.replace(/\s+/g, " ").trim();
      return `(${passage.id}) ${passage.documentName} ${placePages(passage)}: ${text.slice(0, 200)}${text.length > 200 ? " …" : ""}`;
    })
    .join("\n");
}

const ROLES = ["core", "example", "reminder", "exercise"] as const;
type Role = (typeof ROLES)[number];
const MOST_IN_RANGE = 100;

/**
 * The passages an answer names in lines such as
 * `D1.14-D1.16, D2.3 | core | what it gives`, by their role.
 */
export function chosenPassages(
  text: string,
  passages: readonly Passage[],
): Record<Role, Passage[]> {
  const roles = new Map<string, Role>();
  for (const line of text.split("\n")) {
    const [places = "", named = ""] = line.split("|");
    const role = ROLES.find((each) =>
      named.trim().toLowerCase().startsWith(each),
    );
    if (!role) continue;
    for (const [, document, first, last] of places.matchAll(
      /(D\d+)\.(\d+)(?:\s*[-–]\s*(?:D\d+\.)?(\d+))?/g,
    )) {
      const end = Math.min(
        Number(last ?? first),
        Number(first) + MOST_IN_RANGE,
      );
      for (let n = Number(first); n <= end; n++) {
        const id = `${document}.${n}`;
        if (!roles.has(id)) roles.set(id, role);
      }
    }
  }
  const open = passages.filter((passage) => !isSolution(passage));
  return Object.fromEntries(
    ROLES.map((role) => [
      role,
      open.filter(({ id }) => roles.get(id) === role),
    ]),
  ) as Record<Role, Passage[]>;
}

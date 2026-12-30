import { z } from "zod";
import type { SourceDocument } from "@/features/tutoring/domain/course-map";
import { isNone } from "@/features/tutoring/domain/marked-text";
import type { Passage } from "@/features/tutoring/domain/passages";

/**
 * A description of a figure in words can lose what a task needs, so the calls
 * that set, solve and check a task get the page as a picture too, and the
 * Student sees the figure under the task.
 */

/** A page of a Material with a figure, as `tasks.figures` stores it. */
export const figuresSchema = z.array(
  z.object({
    materialId: z.string(),
    /** The name of the document, as the calls know it. */
    document: z.string(),
    page: z.number().int(),
  }),
);
export type FigurePage = z.infer<typeof figuresSchema>[number];

/** The pages of one topic whose figures its tasks may depend on. */
export type TopicFigures = {
  /** Of exercises; their figures may be shown to the Student. */
  shown: FigurePage[];
  /** With a printed solution on them: for the models that solve and check. */
  hidden: FigurePage[];
};

/** The most pages of one kind that a call gets as pictures. */
const MOST_PAGES = 8;

/** Some pages of one document. */
type Pages = { document: string; pageFrom: number; pageTo: number };

const isOn = (pages: Pages, document: string, page: number) =>
  pages.document === document && pages.pageFrom <= page && page <= pages.pageTo;

/**
 * The pages with a figure among the exercises and solutions of a topic.
 * `pictured` are the pages that hold a picture, `solved` all pages of the
 * Course that print a solution: those are never shown, whatever else stands
 * on them.
 */
export function figurePages(
  own: { exercises: readonly Passage[]; solutions: readonly Passage[] },
  documents: readonly SourceDocument[],
  solved: readonly Pages[],
  pictured: ReadonlyArray<{ materialId: string; page: number }>,
): TopicFigures {
  const pagesOf = (list: readonly Passage[]) =>
    list.flatMap((passage) => {
      const source = documents.find(({ id }) => id === passage.document);
      if (!source) return [];
      return pictured
        .filter(
          ({ materialId, page }) =>
            materialId === source.materialId &&
            isOn(passage, passage.document, page),
        )
        .map(({ page }) => ({
          materialId: source.materialId,
          document: source.name,
          page,
          isSolved: solved.some((each) => isOn(each, passage.document, page)),
        }));
    });
  const once = (list: ReturnType<typeof pagesOf>): FigurePage[] =>
    [
      ...new Map(
        list.map(({ materialId, document, page }) => [
          `${materialId} ${page}`,
          { materialId, document, page },
        ]),
      ).values(),
    ]
      .toSorted(
        (a, b) => a.document.localeCompare(b.document) || a.page - b.page,
      )
      .slice(0, MOST_PAGES);
  const exercises = pagesOf(own.exercises);
  return {
    shown: once(exercises.filter(({ isSolved }) => !isSolved)),
    hidden: once([
      ...exercises.filter(({ isSolved }) => isSolved),
      ...pagesOf(own.solutions),
    ]),
  };
}

export const figurePlace = ({ document, page }: FigurePage) =>
  `${document} p. ${page}`;

/**
 * A line of an answer as it may name a page: with the marks around it off.
 * A Material's name may start with a bracket of its own.
 */
function writtenAs(line: string): string[] {
  const bare = line
    .trim()
    .replace(/^[-*]\s+/, "")
    .replaceAll("`", "")
    .replaceAll("**", "")
    .replace(/\.$/, "")
    // A remark without a number, such as "(the graph)".
    .replace(/\s*\([^()\d]*\)$/, "")
    .replace(/\bp\.[ \t]*(?=\d+\]*$)/, "p. ");
  return [
    bare,
    bare.replace(/^\[(.*)\]$/, "$1"),
    bare.replace(/^\[\[(.*)\]\]$/, "$1"),
  ];
}

/**
 * The pages that the lines of an answer name, one each such as `Script p. 5`;
 * null when a line says anything but one of `shown`, so that no figure is
 * dropped from a line that names two.
 */
export function namedFigures(
  text: string,
  shown: readonly FigurePage[],
): FigurePage[] | null {
  if (!text.trim() || isNone(text)) return [];
  const named = text
    .split("\n")
    .filter((line) => line.trim())
    .map((line) => {
      const written = writtenAs(line);
      return shown.find((each) => written.includes(figurePlace(each)));
    });
  return named.every((each) => each !== undefined) ? [...new Set(named)] : null;
}

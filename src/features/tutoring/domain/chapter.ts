import katex from "katex";
import { z } from "zod";
import { parseDrawing, type Drawing } from "@/features/tutoring/domain/drawing";
import { block, fields, isNone } from "@/features/tutoring/domain/marked-text";

/**
 * A chapter is Markdown with a few forms of its own: `:::ask` with a question
 * and its answer, ```draw with data to draw, `[[Script p. 5]]` for a place in
 * the Materials, `[[show: Script p. 5]]` for its figures and `[[uncertain]]`
 * after what stayed open. Chapters from before have `>> ` before a sentence
 * that was highlighted then, and is a normal one now.
 */

/** The database function `clear_course_data` knows this name too. */
export const CHAPTERS = "chapters/";
export const chapterFile = (topicId: string) => `${CHAPTERS}${topicId}.md`;
/** The passages a chapter rests on, for changing it later. */
export const chapterSourcesFile = (topicId: string) =>
  `${CHAPTERS}${topicId}-sources.md`;
/** Which passages that will be, chosen before the chapter is written. */
export const chapterChoiceFile = (topicId: string) =>
  `${CHAPTERS}${topicId}-choice.json`;
/** What the Student marked in it and what was answered. */
export const chapterNotesFile = (topicId: string) =>
  `${CHAPTERS}${topicId}-notes.json`;

export const MARKS = ["unclear", "wrong", "too long"] as const;
export type Mark = (typeof MARKS)[number];

/** `t3-notes.json`: what the Student marked, by the passage as it is now. */
export const notesSchema = z.array(
  z.object({
    passage: z.string(),
    mark: z.enum(MARKS),
    note: z.string(),
    reply: z.string(),
    /** False when the passage stayed as it was. */
    changed: z.boolean(),
    /** The session's turn that stored it. Older notes have none. */
    turn: z.number().optional(),
  }),
);
export type ChapterNote = z.infer<typeof notesSchema>[number];

const UNCERTAIN = "[[uncertain]]";
const DRAWING = /^```draw[ \t]+(\w+)[^\n]*\n([\s\S]*?)\n?```[ \t]*$/;

type ChapterPart =
  | { kind: "text"; text: string }
  | { kind: "question"; question: string; answer: string }
  | { kind: "drawing"; drawing: Drawing }
  | { kind: "figure"; document: string; page: number };

/** One passage of a chapter: what the Student sees and can mark as a whole. */
export type ChapterPassage = {
  /** As it stands in the file. */
  source: string;
  uncertain: boolean;
  part: ChapterPart;
};

const TABLE_LINE = /^[ \t]*\|.*\|[ \t]*$/;
const TABLE_RULE = /^[ \t]*\|(?:[ \t]*:?-+:?[ \t]*\|)+[ \t]*$/;

/**
 * Markdown shows a table only below a header row and its rule; without them
 * the Student reads the bars. Rows that lack them get an empty header.
 */
function withTableHeaders(text: string): string {
  let isCode = false;
  let isFormula = false;
  let row = 0;
  const lines = text.split("\n");
  return lines
    .flatMap((line, index) => {
      if (/^```/.test(line)) isCode = !isCode;
      if (!isCode && line.split("$$").length % 2 === 0) isFormula = !isFormula;
      row = !isCode && !isFormula && TABLE_LINE.test(line) ? row + 1 : 0;
      const next = lines[index + 1] ?? "";
      if (row !== 1 || !TABLE_LINE.test(next) || TABLE_RULE.test(next)) {
        return [line];
      }
      // Bars inside a formula are none of the table's.
      const columns =
        line
          .trim()
          .replace(/\$[^$]*\$/g, "")
          .replaceAll("\\|", "")
          .split("|").length - 2;
      const empty = `|${"  |".repeat(columns)}`;
      return TABLE_RULE.test(line)
        ? [empty, line]
        : [empty, `|${"---|".repeat(columns)}`, line];
    })
    .join("\n");
}

/** The writer's answer in the one form that the rest of the code reads. */
export function tidyChapter(text: string): string {
  return withTableHeaders(
    text
      .replaceAll("\r", "")
      .trim()
      .replace(/^```(?:markdown)?\n([\s\S]*)\n```$/, "$1")
      // The question on its own lines, closed, and then the answer.
      .replace(
        /^:::ask[ \t]*\n+([\s\S]*?)\n:::[ \t]*\n+((?:(?!^:::)[\s\S])*?)\n:::[ \t]*$/gm,
        (_, question: string, answer: string) =>
          `:::ask ${question.trim().replace(/\s*\n\s*/g, " ")}\n${answer.trim()}\n:::`,
      )
      .replace(/^:::ask[ \t]*\n+([^\n]+)\n/gm, ":::ask $1\n")
      .replace(
        /^[ \t]*\\\[[ \t]*$([\s\S]*?)^[ \t]*\\\][ \t]*$/gm,
        (_, formula: string) => `$$$$${formula}$$$$`,
      )
      // A figure stands alone, and what was written beside it under it.
      .replace(/^[ \t]*(\[\[show:[^\]\n]*\]\])[ \t]*(.*)$/gm, "\n$1\n\n$2")
      .replace(/\n{3,}/g, "\n\n")
      .trim(),
  );
}

/** The chapter cut into passages; code, questions and formulas stay whole. */
export function splitChapter(text: string): string[] {
  const passages: string[] = [];
  let current: string[] = [];
  let until: RegExp | null = null;
  const end = () => {
    const passage = current.join("\n").trim();
    if (passage) passages.push(passage);
    current = [];
  };
  for (const line of text.split("\n")) {
    if (until) {
      current.push(line);
      if (until.test(line)) {
        until = null;
        end();
      }
      continue;
    }
    if (/^:::ask\b/.test(line)) {
      end();
      until = /^:::[ \t]*$/;
    } else if (/^```/.test(line)) {
      end();
      until = /^```[ \t]*$/;
    } else if (/^\s*\$\$(?!.*\$\$)/.test(line)) {
      // It belongs to the sentence before it.
      until = /\$\$/;
    } else if (/^(#{1,4} |>> |\[\[show:)/.test(line)) {
      end();
      passages.push(line.trim());
      continue;
    } else if (!line.trim()) {
      end();
      continue;
    }
    current.push(line);
  }
  end();
  return passages;
}

const PLACE = /^(.+?)[ \t]+pp?\.[ \t]*(\d+)/;

/** The document and page that `Script p. 5` names. */
export function placeOf(
  text: string,
): { document: string; page: number } | null {
  const match = PLACE.exec(text.trim());
  return match && { document: match[1]!.trim(), page: Number(match[2]) };
}

function parsePassage(source: string): ChapterPassage {
  const uncertain = source.includes(UNCERTAIN);
  const text = source.replaceAll(UNCERTAIN, "").trim();
  return { source, uncertain, part: partOf(text) };
}

function partOf(text: string): ChapterPart {
  const drawing = DRAWING.exec(text);
  if (drawing) {
    return {
      kind: "drawing",
      drawing: parseDrawing(drawing[1]!.toLowerCase(), drawing[2]!),
    };
  }
  const question = /^:::ask[ \t]*(.*)\n([\s\S]*?)\n?(?::::[ \t]*)?$/.exec(text);
  if (question) {
    return {
      kind: "question",
      question: question[1]!,
      answer: question[2]!.trim(),
    };
  }
  const place = placeOf(/^\[\[show:(.*?)\]\]$/.exec(text)?.[1] ?? "");
  if (place) return { kind: "figure", ...place };
  return { kind: "text", text: text.replace(/^>> /, "") };
}

/** The passages to show; a drawing that cannot be drawn is left out. */
export const chapterPassages = (text: string): ChapterPassage[] =>
  splitChapter(text).flatMap((source) => {
    try {
      return [parsePassage(source)];
    } catch {
      return [];
    }
  });

/** Every `[[Script p. 5]]` of a text as what `link` makes of it. */
export const replacePlaces = (
  text: string,
  link: (place: string) => string,
): string =>
  text.replace(/\[\[(?:show:)?\s*([^\]]+?)\s*\]\]/g, (_, place: string) =>
    link(place),
  );

/** Words the Student reads: without drawings, long formulas and places. */
export const wordCount = (text: string) =>
  text
    .replace(/```[\s\S]*?```/g, "")
    .replace(/\$\$[\s\S]*?\$\$/g, "")
    .replace(/\[\[[^\]]*\]\]/g, "")
    .split(/\s+/)
    .filter((word) => /[\p{L}\d]/u.test(word)).length;

/** What a check found wrong with a passage of a chapter. */
export type Problem = {
  /** The words of the chapter it is about. */
  quote: string;
  problem: string;
  correct: string;
  serious: boolean;
};

/** The findings under `=== PROBLEMS ===`. */
export function problemsOf(answer: string): Problem[] {
  return block(answer, "PROBLEMS")
    .split(/^(?=[\s*\-\d.]*quote:)/im)
    .map((text) =>
      fields(text.replace(/^[\s*\-\d.]*(?=quote:)/i, ""), [
        "quote",
        "problem",
        "correct",
        "weight",
      ]),
    )
    .filter(({ quote, problem }) => quote && !isNone(problem))
    .map(({ quote = "", problem = "", correct = "", weight = "" }) => ({
      quote: quote.replace(/^["“„]|["”“]$/g, "").trim(),
      problem,
      correct,
      serious: /serious/i.test(weight),
    }));
}

/** What the reader could do without, under `=== CUT ===`, one in a line. */
export const cutsOf = (answer: string): Problem[] =>
  block(answer, "CUT")
    .split("\n")
    .map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, ""))
    .filter((line) => line.includes(" | "))
    .map((line) => {
      const at = line.lastIndexOf(" | ");
      return {
        quote: line
          .slice(0, at)
          .replace(/^["“„]|["”“]$/g, "")
          .trim(),
        problem: `The student could do without what begins here. ${line.slice(at + 3).trim()}`,
        correct:
          "nothing: delete it in whole sentences, so that what stays still reads as one text",
        serious: false,
      };
    });

const MATH =
  /\$\$([\s\S]+?)\$\$|(?<![\\$\w])\$(?!\s)([^$\n]+?)(?<![\s\\])\$(?!\d)/g;

/** What code can see: formulas, questions and drawings that do not work. */
export function formProblems(text: string): Problem[] {
  const problems: Problem[] = [];
  const add = (quote: string, problem: string, correct: string) =>
    problems.push({ quote, problem, correct, serious: true });
  for (const [, display, inline] of text
    .replace(/```[\s\S]*?```/g, "")
    .matchAll(MATH)) {
    const formula = (display ?? inline)!;
    try {
      katex.renderToString(formula, { throwOnError: true, strict: false });
    } catch (error) {
      add(
        formula.trim(),
        `This formula can't be displayed: ${String(error).slice(0, 200)}`,
        "the same formula in valid LaTeX",
      );
    }
  }
  for (const passage of splitChapter(text)) {
    if (/^:::ask/.test(passage) && !/\n:::[ \t]*$/.test(passage)) {
      add(
        passage.split("\n")[0]!,
        'This question is not closed with ":::".',
        "the answer, and then a line with only :::",
      );
    }
    if (!DRAWING.test(passage)) continue;
    try {
      parsePassage(passage);
    } catch (error) {
      add(
        passage,
        `The drawing can't be made: ${(error as Error).message}`,
        "a block that works",
      );
    }
  }
  return problems;
}

/** Formulas, questions and drawings with only one of their two ends. */
function looseEnds(text: string): number {
  const prose = text.replace(/^```[\s\S]*?^```[ \t]*$/gm, "");
  let loose = (prose.split("$$").length - 1) % 2;
  if (/^```/m.test(prose)) loose++;
  // A formula inside a sentence ends in its paragraph.
  for (const paragraph of prose.replace(/\$\$|\\\$/g, "").split(/\n\s*\n/)) {
    loose += (paragraph.split("$").length - 1) % 2;
  }
  let isOpen = false;
  for (const line of prose.split("\n")) {
    const opens = /^:::ask\b/.test(line);
    if (!opens && !/^:::[ \t]*$/.test(line)) continue;
    if (opens === isOpen) loose++;
    isOpen = opens;
  }
  return loose + Number(isOpen);
}

/** Whether a repair cut a formula, a question or a drawing in two. */
export const isBroken = (before: string, after: string): boolean =>
  formProblems(after).length > formProblems(before).length ||
  looseEnds(after) > looseEnds(before);

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Where a quoted passage stands, also when its spaces were copied differently. */
function locate(text: string, quote: string): [number, number] | null {
  const wanted = quote.trim();
  if (!wanted) return null;
  const pattern = new RegExp(
    wanted.split(/\s+/).map(escaped).join("\\s+"),
    "g",
  );
  const matches = [...text.matchAll(pattern)];
  // Of a few letters that stand in several places nobody knows which is meant.
  if (matches.length === 0 || (matches.length > 1 && wanted.length < 12)) {
    return null;
  }
  const [{ index, 0: found }] = matches as [RegExpExecArray];
  return [index, index + found.length];
}

/** The chapter with the replacements of a correction, where they fit. */
export function applyRepairs(text: string, answer: string): string {
  const replacements = answer
    .replaceAll("\r", "")
    .matchAll(
      /^=== REPLACE ===\n([\s\S]*?)\n=== WITH ===[ \t]*\n?([\s\S]*?)(?=\n=== |$(?![\s\S]))/gm,
    );
  for (const [, before, after] of replacements) {
    const at = locate(text, before!);
    if (!at) continue;
    const now = isNone(after) ? "" : after!.trim();
    text = text.slice(0, at[0]) + now + text.slice(at[1]);
  }
  return tidyChapter(text);
}

/** Marks the passages of these findings as open, where the Student reads them. */
export function markUncertain(text: string, problems: Problem[]): string {
  const passages = splitChapter(text);
  for (const { quote } of problems) {
    const index = passages.findIndex((passage) => locate(passage, quote));
    const passage = passages[index];
    if (!passage || passage.includes(UNCERTAIN)) continue;
    passages[index] = passage.startsWith(":::ask")
      ? passage.replace(/\n:::[ \t]*$/, ` ${UNCERTAIN}\n:::`)
      : passage.startsWith("```")
        ? passage
        : `${passage} ${UNCERTAIN}`;
  }
  return passages.join("\n\n");
}

/** Without the drawings that still cannot be made. */
export const withoutBrokenDrawings = (text: string): string =>
  splitChapter(text)
    .filter((passage) => {
      if (!DRAWING.test(passage)) return true;
      try {
        parsePassage(passage);
        return true;
      } catch {
        return false;
      }
    })
    .join("\n\n");

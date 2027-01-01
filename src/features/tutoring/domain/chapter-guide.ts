import { z } from "zod";
import { CHAPTERS } from "@/features/tutoring/domain/chapter";
import {
  weightOf,
  type CourseMap,
} from "@/features/tutoring/domain/course-map";
import { block } from "@/features/tutoring/domain/marked-text";

/**
 * What the plan of a chapter decides beyond its text: whether the topic only
 * introduces a field, and the questions that stand beside the field when the
 * Student explains it from memory. Chapters from before have none.
 */
const guideSchema = z.object({
  isOverview: z.boolean(),
  questions: z.array(z.string()),
});
export type ChapterGuide = z.infer<typeof guideSchema>;

export const chapterGuideFile = (topicId: string) =>
  `${CHAPTERS}${topicId}-guide.json`;

export const readGuide = (content: string | undefined): ChapterGuide | null =>
  content === undefined ? null : guideSchema.parse(JSON.parse(content));

const MOST_QUESTIONS = 4;

/** One with an exercise that counts fully never only introduces a field. */
export const canBeOverview = (map: CourseMap, topicId: string): boolean => {
  const exams = new Set(
    map.parts.filter(({ kind }) => kind === "exam").map(({ id }) => id),
  );
  return !map.questions.some(
    (question) =>
      question.topic === topicId &&
      !exams.has(question.part) &&
      weightOf(map, question) === "full",
  );
};

export function guideOf(plan: string, mayBeOverview: boolean): ChapterGuide {
  // Before each question stands what it must not give away. So of a line that
  // doesn't end in a question nothing is shown.
  const questions = block(plan, "QUESTIONS TO EXPLAIN ALONG")
    .split("\n")
    .map((line) => line.split(/\s\|\s/).at(-1)!)
    .map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "").trim())
    .filter((line) => line.endsWith("?"))
    .slice(0, MOST_QUESTIONS);
  return {
    isOverview: mayBeOverview && /^\W*overview\b/i.test(block(plan, "KIND")),
    // A single one is no more than the question of the topic.
    questions: questions.length > 1 ? questions : [],
  };
}

/**
 * The plan of an overview for its writer, without the facts: with them it
 * only joined the planner's sentences. They stand in the passages it gets too;
 * what these leave open and where an idea comes back have fields of their own.
 */
export const outlineOf = (plan: string): string =>
  plan.replace(
    /^facts:[\s\S]*?\n(?=(?:open|later|show|name|ask|part):|===)/gm,
    "",
  );

/** How many words a chapter is meant to have. */
export const wordsFor = ({
  isOverview,
  isBrief,
}: {
  isOverview: boolean;
  isBrief: boolean;
}): [number, number] =>
  isOverview ? [400, 600] : isBrief ? [500, 800] : [700, 1_200];

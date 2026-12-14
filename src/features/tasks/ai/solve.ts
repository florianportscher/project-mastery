import "server-only";
import { Output } from "ai";
import { z } from "zod";
import { PROGRAM_RULES } from "@/features/tasks/ai/tasks";
import { aiTask } from "@/lib/ai/models";

export type SolveInput = {
  /** The Course language, an English name such as German. */
  language: string;
  statement: string;
  /** What the pictures that belong to it show. */
  pictures: string[];
  /** The labels of the final results to give. */
  labels: string[];
};

export const solveSchema = z.object({
  working: z
    .string()
    .describe("Your solution in short steps, Markdown with LaTeX."),
  program: z
    .string()
    .nullable()
    .describe("The mathjs program; null without numbers."),
  missing: z
    .array(z.string())
    .describe(
      "What the statement lacks to solve it with one clear result: a value, a condition, a relation, or a sketch or figure it refers to but does not show. Empty when it has everything.",
    ),
  finalAnswers: z.array(
    z.object({
      label: z.string().describe("One of the labels asked for."),
      value: z
        .string()
        .describe(
          "With a program: the program variable that holds it. Without one: the value as a mathjs expression, such as `17.5 kN` or `n + 1`.",
        ),
      unit: z
        .string()
        .nullable()
        .describe(
          "With a program: the unit of a number, such as kN; null for a plain number, a vector, a matrix or a complex number. Without a program: null.",
        ),
    }),
  ),
});

const SOLVE_INSTRUCTIONS = `You solve a task from a university course on your own, carefully and step by step, as the best student of the course would. Read the statement exactly: every given value, every condition, what is asked. Then give each final result asked for, under its label. If the statement lacks something you need (a value, a condition, what is asked, or a sketch or picture it refers to that you were not given), list it in missing instead of assuming it, and still give your best result.

${PROGRAM_RULES}`;

/**
 * Call settings for the `solve` call, which solves a task without its
 * solution, so code can compare the two results:
 *
 *   streamText({ ...solveSettings(input) })
 */
export function solveSettings(input: SolveInput) {
  return {
    ...aiTask("tutoring"),
    reasoning: "medium" as const,
    instructions: SOLVE_INSTRUCTIONS,
    output: Output.object({ schema: solveSchema }),
    prompt: [
      `Course language: ${input.language}`,
      `## The task\n\n${input.statement}`,
      ...(input.pictures.length > 0
        ? [
            `## Its pictures\n\n${input.pictures.map((p) => `- ${p}`).join("\n")}`,
          ]
        : []),
      `## The final results to give\n\n${input.labels.length > 0 ? input.labels.map((l) => `- ${l}`).join("\n") : "None: only say what the statement lacks."}`,
    ].join("\n\n"),
  };
}

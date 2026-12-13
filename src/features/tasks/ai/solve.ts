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

const SOLVE_INSTRUCTIONS = `You solve a task from a university course on your own, carefully and step by step, as the best student of the course would. Read the statement exactly: every given value, every condition, what is asked. Then give each final result asked for, under its label.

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
      `## The final results to give\n\n${input.labels.map((l) => `- ${l}`).join("\n")}`,
    ].join("\n\n"),
  };
}

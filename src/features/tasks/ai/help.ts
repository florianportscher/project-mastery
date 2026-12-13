import "server-only";
import { Output } from "ai";
import { z } from "zod";
import { aiTask } from "@/lib/ai/models";

export type HelpInput = {
  /** The Course language, an English name such as German. */
  language: string;
  statement: string;
  /** What the task's pictures show. */
  pictures: string[];
  /** The solution in steps: the KC's name and what an answer must show. */
  steps: Array<{ kc: string; shows: string }>;
  solution: string | null;
  /** What the Student has written so far; empty when nothing yet. */
  answer: string;
  /** The help given before, oldest first. */
  earlier: Array<{ question: string | null; reply: string }>;
  /** The Student's side question; null for "Give me a hint". */
  question: string | null;
};

export const helpSchema = z.object({
  reply: z.string().describe("Your reply to the Student, Markdown with LaTeX."),
  steps: z
    .array(z.number().int())
    .describe(
      "The numbers of the steps your reply helps with: for a hint, the step it points to; for a side question, only a step it gives away.",
    ),
});

const HELP_INSTRUCTIONS = `You help a Student who solves a task from their university course from memory, without solving it for them. You get the task, its solution in numbered steps, what the Student has written so far and the help they had before.

"Give me a hint" asks for a little more than the help before: first where to look, then which rule or idea, then the next step. Point to the first step the Student hasn't done yet. Never give the whole solution.

A side question, such as a forgotten definition or what the task means, gets a short, direct answer. It is free unless your reply gives a step away.

List the steps your reply helps with, so they count as done with help. A definition or what the task means helps with none.

Reply in the Course language, in a few sentences, with LaTeX ($…$) for formulas.`;

const numbered = (items: string[]) =>
  items.map((item, i) => `${i + 1}. ${item}`).join("\n");

/**
 * Call settings for the `help` call, which gives a hint or answers a side
 * question in a task:
 *
 *   streamText({ ...helpSettings(input) })
 */
export function helpSettings(input: HelpInput) {
  return {
    ...aiTask("tutoring"),
    reasoning: "low" as const,
    instructions: HELP_INSTRUCTIONS,
    output: Output.object({ schema: helpSchema }),
    prompt: [
      `Course language: ${input.language}`,
      `## The task\n\n${input.statement}`,
      ...(input.pictures.length > 0
        ? [
            `## Its pictures\n\n${input.pictures.map((p) => `- ${p}`).join("\n")}`,
          ]
        : []),
      `## The solution in steps\n\n${numbered(input.steps.map((s) => `**${s.kc}**: ${s.shows}`))}`,
      ...(input.solution
        ? [`## The worked solution\n\n${input.solution}`]
        : []),
      `## What the Student has written so far\n\n${input.answer.trim() || "Nothing yet."}`,
      `## The help before\n\n${
        input.earlier.length > 0
          ? input.earlier
              .map(
                (h) =>
                  `- ${h.question ? `Asked: ${h.question}` : "A hint"}\n  Reply: ${h.reply}`,
              )
              .join("\n")
          : "None."
      }`,
      input.question
        ? `## The side question\n\n${input.question}`
        : "## The Student asks for a hint",
    ].join("\n\n"),
  };
}

import "server-only";
import { Output } from "ai";
import { z } from "zod";
import { aiTask } from "@/lib/ai/models";

type InputKc = { name: string; description: string };

export type QuickQuestionsInput = {
  /** The Course language, an English name such as German. */
  language: string;
  /** The KCs the next chapter may teach, in plan order. */
  next: InputKc[];
  /** The Prerequisites they build on. */
  basics: InputKc[];
};

export const quickQuestionsSchema = z.object({
  questions: z.array(
    z.object({
      question: z.string(),
      right: z.string().describe("The right choice."),
      wrong: z
        .array(z.string())
        .describe("Two or three wrong choices, each a typical gap's answer."),
      kcs: z
        .array(z.number().int())
        .describe("The numbers of the KCs the question finds out about."),
    }),
  ),
});

const QUICK_QUESTIONS_INSTRUCTIONS = `A Student is about to read a chapter on the next KCs of their Course (a KC is one thing to master). You write one or two quick multiple-choice questions that find out what they already know of these KCs and of the basics they build on. The answers only shape the chapter: there is no feedback.

- A question asks them to use an idea in a small case they work out in their head in a few seconds, not to recall a name. For example: "A matrix turns the arrow $(1, 0)$ into $(3, 0)$. What is the eigenvalue?"
- Ask about the basic the next KCs rely on most if there is one, and about the first next KCs.
- One right choice and two or three wrong ones, each the answer of a typical gap. No choice that is also right in another reading, and no "all of the above". The app adds "I don't know".
- One or two sentences, in the Course language, with the terms of the KCs and LaTeX ($…$) for formulas.`;

const numbered = (kcs: InputKc[], from: number) =>
  kcs
    .map((kc, i) => `${from + i}. **${kc.name}**: ${kc.description}`)
    .join("\n");

/**
 * Call settings for the `quick-questions` call; the KCs are numbered, the
 * next ones first, then the basics:
 *
 *   streamText({ ...quickQuestionsSettings(input) })
 */
export function quickQuestionsSettings(input: QuickQuestionsInput) {
  return {
    ...aiTask("tutoring"),
    reasoning: "low" as const,
    instructions: QUICK_QUESTIONS_INSTRUCTIONS,
    output: Output.object({ schema: quickQuestionsSchema }),
    prompt: [
      `Course language: ${input.language}`,
      `## The next KCs\n\n${numbered(input.next, 1)}`,
      `## The basics they build on\n\n${input.basics.length > 0 ? numbered(input.basics, input.next.length + 1) : "None."}`,
    ].join("\n\n"),
  };
}

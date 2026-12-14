import "server-only";
import { Output } from "ai";
import { z } from "zod";
import { aiTask } from "@/lib/ai/models";

export type FixInput = {
  /** The chapter with numbered paragraphs (`numberedParagraphs`). */
  numbered: string;
  /** The pages it was written from, as text (`pagesText`). */
  pages: string;
  /** The mistakes, one a line, each with its paragraph. */
  mistakes: string[];
};

export const fixSchema = z.object({
  paragraphs: z.array(
    z.object({
      number: z.number().int().describe("The paragraph's number."),
      text: z
        .string()
        .describe("The paragraph's whole new text, without its number."),
    }),
  ),
});

/** The tested prompt of docs/agents/notes/tutoring-trials.md. */
const FIX_INSTRUCTIONS = `You correct mistakes in a textbook chapter. You get the chapter with numbered paragraphs, the pages it was written from, and a list of mistakes a checker found.

Return the new text of each paragraph that has to change, with its number.

- Make the smallest change that is right. If an example is sound and only its page link is wrong, correct or remove the link and leave the example alone.
- A drawing that shows the answer of the question below it moves into the fold with the answer. A picture from the Materials that does not show what the text says is replaced by the reference of one that does (the pages list their pictures), or removed with the sentences that rely on it. Never repair a wrong picture by changing only its description or its page number.
- Keep the rest of the paragraph word for word, in the same language, notation and tone.
- Then read the paragraphs before and after. If one of them still uses the old number, word or direction, return it as well, so that the chapter fits together again.
- A corrected sentence has to explain, not only be true. If the wrong statement carried a reason, give the right reason.
- The checker can be wrong. If the chapter was right, do not return the paragraph.`;

/**
 * Call settings for the `fix` call, which returns the whole paragraphs that
 * change:
 *
 *   streamText({ ...fixSettings(input) })
 */
export function fixSettings(input: FixInput) {
  return {
    ...aiTask("tutoring"),
    reasoning: "medium" as const,
    instructions: FIX_INSTRUCTIONS,
    output: Output.object({ schema: fixSchema }),
    prompt: [
      `## The pages\n\n${input.pages}`,
      `## The chapter\n\n${input.numbered}`,
      `## The mistakes\n\n${input.mistakes.map((m) => `- ${m}`).join("\n")}`,
    ].join("\n\n"),
  };
}

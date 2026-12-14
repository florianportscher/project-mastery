import "server-only";
import { Output } from "ai";
import { z } from "zod";
import { aiTask } from "@/lib/ai/models";

export type AskInput = {
  /** The Course language, an English name such as German. */
  language: string;
  /** The chapter with numbered paragraphs (`numberedParagraphs`). */
  numbered: string;
  /** The pages it was written from, as text (`pagesText`). */
  pages: string;
  /** The passage the Student marked, as they see it; null for none. */
  passage: string | null;
  question: string;
};

export const askSchema = z.object({
  reply: z
    .string()
    .describe("The answer to the Student, in two or three sentences."),
  paragraphs: z
    .array(
      z.object({
        number: z.number().int().describe("The paragraph's number."),
        text: z
          .string()
          .describe("The paragraph's whole new text, without its number."),
      }),
    )
    .describe("The paragraphs that change; usually none."),
});

const ASK_INSTRUCTIONS = `A Student reads a chapter written for them from their Materials and asks about it. You get the chapter with numbered paragraphs, the passage they marked if they marked one, the pages the chapter was written from, and their question.

- **reply**: answer in two or three sentences, in the language of the question, with the terms and notation of the chapter. Where the answer comes from a page, link it as the chapter does: \`([p. 25](M1#25))\`. If the question gives you the Student's mistake, say what was wrong in their thinking.
- **paragraphs**: if the question shows that the text was unclear, wrong or missed a step there, return the whole new text of each paragraph that has to change, with its number. That is usually the paragraph of the marked passage, and often none: a question the text already answers clearly changes nothing. Change only what makes the spot clear, and keep the rest of the paragraph word for word, with its links, pictures and folded answers.
- If they ask for the passage shorter or in more detail, rewrite its paragraphs that way, keep what teaches, and reply in one sentence.

Mark a fact the pages don't contain with \`[added]\`, as the chapter does.`;

/**
 * Call settings for the `ask` call, which answers a question about a
 * chapter and returns the paragraphs it replaces:
 *
 *   streamText({ ...askSettings(input) })
 */
export function askSettings(input: AskInput) {
  return {
    ...aiTask("tutoring"),
    reasoning: "medium" as const,
    instructions: ASK_INSTRUCTIONS,
    output: Output.object({ schema: askSchema }),
    prompt: [
      `Course language: ${input.language}`,
      `## The pages\n\n${input.pages}`,
      `## The chapter\n\n${input.numbered}`,
      `## The marked passage\n\n${input.passage?.trim() || "None: the question is about the whole chapter."}`,
      `## The question\n\n${input.question}`,
    ].join("\n\n"),
  };
}

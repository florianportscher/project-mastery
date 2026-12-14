import "server-only";
import { Output } from "ai";
import { z } from "zod";
import { aiTask } from "@/lib/ai/models";

/** A page the check sees as an image, by its short reference. */
export type CheckImage = { ref: string; bytes: Uint8Array; mediaType: string };

export type CheckInput = {
  /** The chapter with numbered paragraphs (`numberedParagraphs`). */
  numbered: string;
  images: CheckImage[];
  /** The pages beyond the images, as text (`pagesText`). */
  morePages: string;
};

const CLAIM_KINDS = [
  "calculation",
  "direction",
  "consequence",
  "page",
  "fit",
] as const;

/**
 * Every claim that could be wrong, with its own working before the
 * verdict, in this order: asked for mistakes only, the model found none.
 */
export const checkSchema = z.object({
  claims: z.array(
    z.object({
      paragraph: z.number().int().describe("The claim's paragraph number."),
      kind: z.enum(CLAIM_KINDS),
      claim: z.string().describe("What the chapter claims, in one line."),
      workedOut: z
        .string()
        .describe(
          "How it comes out when you work it out yourself, in one line, before looking at what the chapter says.",
        ),
      // "right" first: the mock model answers the first value.
      verdict: z.enum(["right", "wrong"]),
      correction: z
        .string()
        .nullable()
        .describe("For a wrong claim, what is right; else null."),
    }),
  ),
});

/** The tested prompt of docs/agents/notes/tutoring-trials.md. */
const CHECK_INSTRUCTIONS = `You check a textbook chapter before a Student learns from it. The chapter was written by someone who makes mistakes in almost every chapter, usually in half a sentence that sounds right. You get the chapter with numbered paragraphs, and the pages of the Materials it was written from as images.

Go through the chapter from the first paragraph to the last, tables, folded answers and drawings included, and list the claims that could be wrong:

- **calculation:** every calculated number. Work it out again from the start.
- **direction:** every statement that something is larger, smaller, more, less, earlier, later, wider, higher, left or right, or that it rises or falls when something else changes. Try it with two simple numbers or read it off the picture, then compare.
- **consequence:** every "because", "therefore", "only if", and every "whoever does X gets Y". Follow it through with an example.
- **page:** every statement linked to a page. Compare it with the image.
- **fit:** every place where a number, name or case differs from what an earlier paragraph said, a text describes a drawing that does not show it, or a question has no answer. Also: a drawing or picture outside a fold that shows the answer of a question below it; a picture from the Materials that, compared with its page image, does not show what the text says about it; and a last example that has no solved part, or lacks a quantity that its remaining steps need.

Skip what only names or announces something.

For each claim, first write in one line how it comes out when you work it out yourself, without looking at what the chapter says. Only then decide: \`right\`, or \`wrong\` with what is right. A correct simplification and a rounding in the last digit are \`right\`.`;

/**
 * Call settings for the `check` call, which lists the chapter's claims and
 * judges each against the page images:
 *
 *   streamText({ ...checkSettings(input) })
 */
export function checkSettings(input: CheckInput) {
  const images = input.images.flatMap((image) => [
    { type: "text" as const, text: `Page ${image.ref}:` },
    {
      type: "file" as const,
      data: image.bytes,
      mediaType: image.mediaType,
    },
  ]);
  return {
    ...aiTask("tutoring"),
    reasoning: "medium" as const,
    instructions: CHECK_INSTRUCTIONS,
    output: Output.object({ schema: checkSchema }),
    messages: [
      {
        role: "user" as const,
        content: [
          ...images,
          ...(input.morePages
            ? [
                {
                  type: "text" as const,
                  text: `More pages, as text:\n\n${input.morePages}`,
                },
              ]
            : []),
          { type: "text" as const, text: `The chapter:\n\n${input.numbered}` },
        ],
      },
    ],
  };
}

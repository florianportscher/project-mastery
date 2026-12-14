import "server-only";
import { Output } from "ai";
import { z } from "zod";
import { aiTask } from "@/lib/ai/models";

type Photo = { bytes: Uint8Array; mediaType: string };

export type OwnStartInput = {
  /** The Course language, an English name such as German. */
  language: string;
  /** Every KC of the Course by name, numbered from 1. */
  kcs: Array<{ name: string; description: string }>;
} & (
  | {
      question: string;
      /** The passages the search found, with their short page references. */
      passages: Array<{ ref: string; label: string; text: string }>;
    }
  | { photos: Photo[] }
);

export const ownStartSchema = z.object({
  reply: z
    .string()
    .describe(
      "For a question: the answer, Markdown with LaTeX and page links. Empty for a photo.",
    ),
  exercise: z
    .string()
    .describe(
      "For a photo: the exercise as text, word for word, Markdown with LaTeX. Empty for a question.",
    ),
  kcs: z
    .array(z.number().int())
    .describe("The numbers of the KCs it is about, the most important first."),
});

export type OwnStartOutput = z.infer<typeof ownStartSchema>;

const OWN_START_INSTRUCTIONS = `A Student starts studying their university course with something of their own: a question, or a photo of an exercise. You get it, the numbered KCs of their course (a KC is one thing to master), and for a question the passages of their Materials a search found.

For a question:
- reply: answer it in a few sentences from the passages, in the language of the question, with the terms and notation of the Materials. Link each page you use as given: \`([p. 25](M1#25))\`. If the passages hold nothing about it, say so in one sentence and answer nothing from elsewhere.
- exercise: empty.

For a photo:
- exercise: write the exercise down as text, word for word, with LaTeX for formulas, and describe in words what a drawing or table on it shows. If there are several, take the first whole one.
- reply: empty.

kcs: the numbers of the KCs it is about, at most six, the most important first; none if no KC fits.`;

const numbered = (items: string[]) =>
  items.map((item, i) => `${i + 1}. ${item}`).join("\n");

/**
 * Call settings for the `own-start` call, which answers an own question
 * from the Materials or reads an exercise from a photo, and names the KCs
 * it is about:
 *
 *   streamText({ ...ownStartSettings(input) })
 */
export function ownStartSettings(input: OwnStartInput) {
  const context = [
    `Course language: ${input.language}`,
    `## The KCs\n\n${numbered(input.kcs.map((kc) => `**${kc.name}**: ${kc.description}`))}`,
  ];
  const content =
    "question" in input
      ? [
          {
            type: "text" as const,
            text: [
              ...context,
              `## The passages\n\n${input.passages.map((p) => `### ${p.label} (${p.ref})\n\n${p.text}`).join("\n\n") || "None found."}`,
              `## The question\n\n${input.question}`,
            ].join("\n\n"),
          },
        ]
      : [
          {
            type: "text" as const,
            text: [...context, "## The photo\n\nBelow."].join("\n\n"),
          },
          ...input.photos.map((photo) => ({
            type: "file" as const,
            data: photo.bytes,
            mediaType: photo.mediaType,
          })),
        ];
  return {
    ...aiTask("tutoring"),
    reasoning: "low" as const,
    instructions: OWN_START_INSTRUCTIONS,
    output: Output.object({ schema: ownStartSchema }),
    messages: [{ role: "user" as const, content }],
  };
}

import "server-only";
import { Output } from "ai";
import { z } from "zod";
import { aiTask } from "@/lib/ai/models";

export type Photo = { bytes: Uint8Array; mediaType: string };

export type FeedbackInput = {
  /** The Course language, an English name such as German. */
  language: string;
  statement: string;
  /** What the task's pictures show. */
  pictures: string[];
  /** The solution in steps: the KC's name and what an answer must show. */
  steps: Array<{ kc: string; shows: string }>;
  solution: string | null;
  /** The labels of the final results code compares. */
  labels: string[];
  /** Prerequisites of the task's KCs that may be used on the way. */
  prerequisites: Array<{ name: string; description: string }>;
  /** What the Student typed, or what they corrected the reading to. */
  text: string | null;
  photos: Photo[];
  /** The answer before the correction, with its judgement; null at first. */
  earlier: { answer: string; judgement: string } | null;
};

export const feedbackSchema = z.object({
  read: z
    .string()
    .describe(
      "What you read from the photos, word for word, Markdown with LaTeX. Empty without photos.",
    ),
  readable: z
    .boolean()
    .describe(
      "False only when the photos can't be read well enough to judge the answer.",
    ),
  steps: z.array(
    z.object({
      step: z.number().int().describe("The number of the step."),
      flaws: z
        .array(
          z.object({
            kind: z
              .enum(["small", "wrong", "missing"])
              .describe(
                "small: a typo, a small calculation error, a minor fact left out. wrong: a wrong idea, direction or sign, or a needed part of the calculation left out. missing: something the task asked for that isn't there, or a step the answer doesn't reach.",
              ),
            what: z.string().describe("The flaw in a few words."),
          }),
        )
        .describe(
          "Every flaw of the answer in this step, before the reason. Empty when the answer shows the step fully.",
        ),
      reason: z
        .string()
        .describe(
          "One or two sentences to the Student: what is right, or what each flaw is and why it is one, without the solution.",
        ),
    }),
  ),
  finalAnswers: z
    .array(
      z.object({
        label: z.string().describe("One of the labels of the final results."),
        value: z
          .string()
          .describe(
            "The Student's result as a mathjs expression, such as `17.5 kN` or `n + 1`.",
          ),
      }),
    )
    .describe("Only the final results the Student gave."),
  prerequisites: z
    .array(z.number().int())
    .describe("The numbers of the Prerequisites the answer used correctly."),
});

export type FeedbackOutput = z.infer<typeof feedbackSchema>;

const FEEDBACK_INSTRUCTIONS = `You judge a Student's answer to a task from their university course, step by step, as a fair examiner. You get the task, its solution in numbered steps (each with what an answer must show), and the answer: typed, or as photos of their paper.

For each step, first list every flaw of the answer in it, each with its kind, and only then write the reason. You give no judgement: code judges the step from its flaws.
- small: a typo, a small calculation error, a minor fact left out. Nothing else is small.
- wrong: a wrong idea, a wrong direction or sign, a mixed-up concept, or a needed part of the calculation left out (a term, a case, a sign of an area).
- missing: something the task asked for that isn't in the answer, such as a requested diagram, sketch, term, justification or part of the task, or a step the answer doesn't reach or you can't find.
A step the answer shows fully has no flaws.

A fair examiner:
- counts the idea, not the wording.
- takes another correct way as fully right.
- doesn't count a follow-on mistake again: a step that works correctly with an earlier wrong result has no flaw.
- only counts as missing what the task asked for.
- in doubt between small and wrong, takes small. Something asked for and not there is always missing, never small.

The reason speaks to the Student. It says what is right, or names the mistake and why it is one, but never gives the solution or the next step away: the Student corrects it themselves.

With photos, first write down what you read, word for word, with LaTeX for formulas. If they can't be read well enough to judge, say so in readable and judge nothing.

Give each final result the Student reached under its label, as they wrote it, so code can compare it. Name the Prerequisites the answer used correctly on the way.

If an earlier answer and its judgement are given, the Student has corrected that answer: judge the answer as it stands now.

Write the reasons in the Course language, with LaTeX ($…$) for formulas.`;

const numbered = (items: string[]) =>
  items.map((item, i) => `${i + 1}. ${item}`).join("\n");

/**
 * Call settings for the `feedback` call, which reads an answer and judges
 * each step of the task:
 *
 *   streamText({ ...feedbackSettings(input) })
 */
export function feedbackSettings(input: FeedbackInput) {
  const task = [
    `Course language: ${input.language}`,
    `## The task\n\n${input.statement}`,
    ...(input.pictures.length > 0
      ? [`## Its pictures\n\n${input.pictures.map((p) => `- ${p}`).join("\n")}`]
      : []),
    `## The solution in steps\n\n${numbered(input.steps.map((s) => `**${s.kc}**: ${s.shows}`))}`,
    ...(input.solution ? [`## The worked solution\n\n${input.solution}`] : []),
    `## The final results\n\n${input.labels.length > 0 ? input.labels.map((l) => `- ${l}`).join("\n") : "None that code compares."}`,
    `## Prerequisites\n\n${input.prerequisites.length > 0 ? numbered(input.prerequisites.map((p) => `**${p.name}**: ${p.description}`)) : "None."}`,
    ...(input.earlier
      ? [
          `## The earlier answer\n\n${input.earlier.answer}`,
          `## Its judgement\n\n${input.earlier.judgement}`,
        ]
      : []),
  ].join("\n\n");
  const answer = input.text?.trim()
    ? `## The answer${input.earlier ? ", corrected" : ""}\n\n${input.text.trim()}`
    : `## The answer${input.earlier ? ", corrected" : ""}\n\nOn the photos.`;
  return {
    ...aiTask("tutoring"),
    reasoning: "medium" as const,
    instructions: FEEDBACK_INSTRUCTIONS,
    output: Output.object({ schema: feedbackSchema }),
    messages: [
      {
        role: "user" as const,
        content: [
          { type: "text" as const, text: task },
          { type: "text" as const, text: answer },
          ...input.photos.map((photo) => ({
            type: "file" as const,
            data: photo.bytes,
            mediaType: photo.mediaType,
          })),
        ],
      },
    ],
  };
}

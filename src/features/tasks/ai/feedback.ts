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
      judgement: z.enum(["right", "slip", "wrong", "open"]),
      reason: z
        .string()
        .describe(
          "One or two sentences to the Student: what is right, or what the mistake is and why it is one, without the solution.",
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

For each step, give one judgement:
- right: the answer shows it.
- slip: the idea is there, with a small flaw: a typo, a small calculation error, a minor fact left out.
- wrong: the idea is missing or mixed up.
- open: the answer doesn't reach it, or you can't tell.

A fair examiner:
- counts the idea, not the wording. What would cost at most a small deduction in the exam is a slip.
- only misses what the task asked for.
- takes another correct way as right, and doesn't count a follow-on mistake again: a step that works correctly with an earlier wrong result is right.
- takes the milder of two judgements when unsure.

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

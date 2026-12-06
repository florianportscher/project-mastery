import { z } from "zod";

/** The most parts one Question has. */
export const MAX_PARTS = 6;

export const askInputSchema = z.object({
  // First, so the model writes it before the question it leads into. Part of
  // the call, because text written ahead of it often ended the reply without
  // the call.
  leadIn: z
    .string()
    .max(20_000)
    .describe(
      "Everything the Student reads in this reply above the card, in Markdown with LaTeX: your opening, feedback or explanation, and the line that leads into the task. Empty when you have nothing to say before the card.",
    ),
  // Between leadIn and the case, in this order: each part is written with its
  // expected answer first, and the case after the parts it serves.
  parts: z
    .array(
      z.object({
        expected: z
          .array(z.string().min(1).max(300))
          .min(1)
          .max(3)
          .describe(
            "What a full answer to this part holds, as one to three points, each short. Shown to the Student after grading.",
          ),
        form: z
          .enum(["short", "long", "choice"])
          .describe(
            "The field it is answered in: short for a term, a number or a formula; long for a few sentences; choice for a pick among easily confused cases, with a Why? field beside the options.",
          ),
        options: z
          .array(z.string().min(1).max(300))
          .min(2)
          .max(4)
          .nullable()
          .describe(
            "For form choice only: the 2 to 4 options, the confusable cases, each a short statement; null for any other form. The Student picks one and says why.",
          ),
        prompt: z
          .string()
          .min(1)
          .max(2000)
          .describe(
            "What this part asks, as the Student reads it above its field, in Markdown with LaTeX.",
          ),
        kcId: z.string().describe("The id of the KC of this Course it tests."),
      }),
    )
    .min(1)
    .max(MAX_PARTS)
    .describe(
      "The 1 to 6 parts the Student answers, each in its own field, in order: position 1 is the first.",
    ),
  prompt: z
    .string()
    .min(1)
    .max(20_000)
    .describe(
      "The case all parts work on, as the Student reads it above the parts, in Markdown with LaTeX. Complete on its own: give all data the Student needs.",
    ),
  problemId: z
    .string()
    .nullish()
    .describe(
      "The id of the Problem from findProblems when the question poses the whole of it, since grading then needs a value for each of its final results; omit it for your own question, also one that asks only some parts of a Problem.",
    ),
});

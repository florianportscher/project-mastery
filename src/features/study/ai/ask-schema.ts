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
            "Written first: the one to three points a full answer to this part contains, each in a few words. Only what this part's question asks, not everything the KC says, and none of it written in the case. The Student sees them beside the part once it is graded.",
          ),
        form: z
          .enum(["short", "long", "choice"])
          .describe(
            "Chosen from the expected answer: short when it is a term, a name or a number; choice when it is one of two to four easily confused cases, with a Why? field beside the options; long only when it is an explanation or an argument.",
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
            "What this part asks, as the Student reads it above its field, in Markdown with LaTeX: one question, with one question mark, that says how much it wants when that is not plain (how many items, one sentence).",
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
      "Written after the parts, shown above them: the case, the facts the parts work on, in Markdown with LaTeX. It states none of the parts' expected points; a part that only recalls a fact or a definition needs no facts, so the case can be one line.",
    ),
  problemId: z
    .string()
    .nullish()
    .describe(
      "The id of the Problem from findProblems when the question poses the whole of it, since grading then needs a value for each of its final results; omit it for your own question, also one that asks only some parts of a Problem.",
    ),
});

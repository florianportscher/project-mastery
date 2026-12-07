import { Output, type ModelMessage } from "ai";
import { z } from "zod";
import {
  MAX_OPEN_WRONG_IDEA_LENGTH,
  MAX_OPEN_WRONG_IDEAS,
  ASKED_TOPIC_NOTE_LENGTH,
  touchedTopicNotes,
  type CloseInput,
  type CloseNotes,
} from "@/features/study/domain/close";
import { MAX_MEMORY_LENGTH } from "@/features/study/schemas";
import { aiTask } from "@/lib/ai/models";

/**
 * The one model call that closes an ended Study session (task `close`,
 * #187, #251): a Topic note with its open wrong ideas (#536) per Topic the
 * session's Attempts touched, up to
 * 3 Memory lines and, once the Memory is long, a condensed Memory.
 */

const INSTRUCTIONS = `You keep the notes of an AI tutor for a university course. A Student's study session just ended. You get JSON: the transcript of the session (student and tutor), the questions the tutor asked with the Student's answers and each attempt's result per knowledge component (KC) and the help given, the Topics those KCs belong to with each Topic's note and open wrong ideas so far, and the Memory, the tutor's notes about this Student for the whole course.

Write:
1. topicNotes: one note for each Topic in topics, with its id as topicId, at most ${ASKED_TOPIC_NOTE_LENGTH} characters. It replaces the Topic's old note, so keep what still holds from it. Say what clicked and what kept going wrong in this Topic: the misconceptions, slips and steps the Student needed help with, and what helped them. Give none when topics is empty.
   With each note, openWrongIdeas: 0 to ${MAX_OPEN_WRONG_IDEAS} wrong ideas of this Topic that are still open, each with the kcId of the KC it is about and a text of at most ${MAX_OPEN_WRONG_IDEA_LENGTH} characters naming the wrong idea itself, such as "thinks thrust grows with exit area alone". A wrong idea is open when the Student showed it in this session, or it is in the Topic's openWrongIdeas so far, and no answer without help (help none) has corrected it since. Keep one from the list so far unless an answer without help on its KC got it right in this session; one answered wrong again stays. A wrong idea corrected only with help or not at all stays open.
2. memoryLines: 0 to 3 new lines for the Memory, each at most 200 characters, without a date. Only the Student's preferences and context (how they like to study, their schedule, their exam situation), never what they know or can do. Leave out what the Memory already says. Usually there is nothing new: give none.
3. condensedLines: only when condensesMemory is true, the Memory rewritten to at most half its length as a list with one entry per line: merge repeats into one entry, drop what is outdated, keep the dates where useful. Plain text only. Otherwise null.

Rules for the notes:
- Never claim mastery: no "has mastered", "knows", "understands fully".
- Write for the tutor of a later session, plainly and specifically. No praise.`;

const schema = z.object({
  topicNotes: z
    .array(
      z.object({
        topicId: z.string(),
        text: z.string().trim().min(1),
        openWrongIdeas: z.array(
          z.object({
            kcId: z.string(),
            text: z.string().trim().min(1),
          }),
        ),
      }),
    )
    .max(30),
  memoryLines: z.array(z.string().trim().min(1).max(200)).max(3),
  // An array: a model asked for line breaks inside one text glued the lines
  // together.
  condensedLines: z.array(z.string().trim().min(1).max(300)).max(60).nullable(),
});

export function closeCall(input: CloseInput) {
  return {
    call: {
      ...aiTask("close"),
      instructions: INSTRUCTIONS,
      output: Output.object({ schema }),
      messages: [
        {
          role: "user" as const,
          content: [{ type: "text" as const, text: JSON.stringify(input) }],
        },
      ] as ModelMessage[],
    },
    /**
     * The model's output as the session's notes: Topic notes only for the
     * touched Topics, a condensed Memory only when it was asked for and fits
     * the Memory, which refuses a longer text and with it the whole store.
     * Throws when it is no valid output.
     */
    notes(output: unknown): CloseNotes {
      const parsed = schema.parse(output);
      const condensed = parsed.condensedLines?.join("\n") ?? null;
      return {
        topicNotes: touchedTopicNotes(input, parsed.topicNotes),
        memoryLines: parsed.memoryLines,
        condensedMemory:
          input.condensesMemory &&
          condensed !== null &&
          condensed.length <= MAX_MEMORY_LENGTH
            ? condensed
            : null,
      };
    },
  };
}

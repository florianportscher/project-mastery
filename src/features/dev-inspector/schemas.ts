import { z } from "zod";

export const chunkMarkdownSchema = z.object({ chunkId: z.uuid() });

/** The input of the actions that read one model call (a Langfuse observation id). */
export const callDetailSchema = z.object({
  callId: z.string().min(1),
});

export const MAX_FLAG_NOTE_LENGTH = 1000;

/** What Send to developer sends: a Course's map build, or one of its sessions. */
export const sendFlagSchema = z.object({
  courseId: z.uuid(),
  sessionId: z.uuid().optional(),
  buildStartedAt: z.string().max(40).optional(),
  note: z.string().trim().max(MAX_FLAG_NOTE_LENGTH),
});

// The JSON a session stores. The page must open for old sessions too, so
// what no longer fits reads as absent instead of failing.

export const taskStepsSchema = z
  .array(
    z.object({
      kcId: z.string(),
      shows: z.string(),
      part: z.string().nullish(),
    }),
  )
  .nullable()
  .catch(null);

export const finalAnswersSchema = z
  .array(z.object({ label: z.string(), value: z.string() }))
  .catch([]);

export const helpGivenSchema = z
  .array(
    z.object({
      kind: z.enum(["hint", "question", "solution"]),
      question: z.string().nullable(),
      reply: z.string(),
      steps: z.array(z.number()),
    }),
  )
  .catch([]);

export const feedbackLinesSchema = z
  .array(
    z.object({
      step: z.number().nullable(),
      kcId: z.string(),
      judgement: z.string(),
      reason: z.string(),
      flaws: z
        .array(z.object({ kind: z.string(), what: z.string() }))
        .optional(),
    }),
  )
  .nullable()
  .catch(null);

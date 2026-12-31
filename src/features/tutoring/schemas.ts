import { z } from "zod";
import { MARKS } from "@/features/tutoring/domain/chapter";

export const MAX_MESSAGE_LENGTH = 4_000;

export const courseActionSchema = z.object({ courseId: z.uuid() });

export const waitForFilesSchema = courseActionSchema.extend({
  isUploading: z.boolean().default(false),
});

export const followReadingSchema = courseActionSchema.extend({
  materialId: z.uuid(),
});

export const sendMessageSchema = z.object({
  courseId: z.uuid(),
  text: z
    .string()
    .trim()
    .min(1, "Write a message first.")
    .max(MAX_MESSAGE_LENGTH, "This message is too long."),
});

export const MAX_ANSWER_LENGTH = 10_000;
export const MAX_NOTE_LENGTH = 1_000;

export const topicActionSchema = z.object({
  courseId: z.uuid(),
  topicId: z.string().regex(/^t\d{1,4}$/),
});

export const askTutorSchema = topicActionSchema.extend({
  text: z
    .string()
    .trim()
    .min(1, "Write a question first.")
    .max(MAX_MESSAGE_LENGTH, "This question is too long."),
});

export const changeTopicsSchema = courseActionSchema.extend({
  partId: z.string().regex(/^P\d{1,4}$/),
  wish: z
    .string()
    .trim()
    .min(1, "Say what should change.")
    .max(MAX_NOTE_LENGTH, "This is too long."),
});

export const startTopicSchema = topicActionSchema.extend({
  with: z.enum(["try", "chapter"]),
});

export const answerTaskSchema = topicActionSchema.extend({
  taskId: z.uuid(),
  answer: z
    .string()
    .trim()
    .min(1, "Write an answer first.")
    .max(MAX_ANSWER_LENGTH, "This answer is too long."),
});

export const taskActionSchema = topicActionSchema.extend({ taskId: z.uuid() });

export const markPassageSchema = topicActionSchema.extend({
  passage: z.string().min(1).max(20_000),
  mark: z.enum(MARKS),
  note: z.string().trim().max(MAX_NOTE_LENGTH, "This note is too long."),
});

/** `tasks.earlier` as stored. */
export const earlierSchema = z.array(
  z.object({
    answer: z.string(),
    verdict: z.enum(["correct", "wrong", "unclear"]),
    feedback: z.string(),
  }),
);

/** `sessions.chat` as stored. */
export const chatSchema = z.array(
  z.object({
    from: z.enum(["student", "tutor", "app"]),
    text: z.string(),
    at: z.string().optional(),
  }),
);

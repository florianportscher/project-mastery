import { z } from "zod";

export const MAX_MESSAGE_LENGTH = 4_000;

export const courseActionSchema = z.object({ courseId: z.uuid() });

export const sendMessageSchema = z.object({
  courseId: z.uuid(),
  text: z
    .string()
    .trim()
    .min(1, "Write a message first.")
    .max(MAX_MESSAGE_LENGTH, "This message is too long."),
});

/** `sessions.chat` as stored. */
export const chatSchema = z.array(
  z.object({ from: z.enum(["student", "tutor", "app"]), text: z.string() }),
);

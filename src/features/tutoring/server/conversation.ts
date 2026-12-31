import "server-only";
import {
  isBefore,
  replyCutoff,
  replyStopped,
} from "@/features/tutoring/domain/session";
import { chatSchema } from "@/features/tutoring/schemas";
import type { Conversation } from "@/features/tutoring/types";

/** A stored session as the Student sees it, also when its work has died. */
export function toConversation(row: {
  working: boolean;
  heartbeat_at: string;
  chat: unknown;
}): Conversation {
  const chat = chatSchema.parse(row.chat);
  const died = row.working && isBefore(row.heartbeat_at, replyCutoff());
  return died
    ? { working: false, chat: [...chat, replyStopped] }
    : { working: row.working, chat };
}

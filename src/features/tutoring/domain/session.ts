import type { ChatEntry } from "@/features/tutoring/types";

/** How long a preparation may go without a sign of life. */
const PREPARATION_LEASE_MS = 15 * 60_000;
/** The same for one reply, whose model call ends after 170 seconds. */
const REPLY_LEASE_MS = 5 * 60_000;

const ago = (ms: number, now: number) => new Date(now - ms).toISOString();

/** Work untouched since before this time has died and may start again. */
export const preparationCutoff = (now = Date.now()) =>
  ago(PREPARATION_LEASE_MS, now);
export const replyCutoff = (now = Date.now()) => ago(REPLY_LEASE_MS, now);

export const isBefore = (at: string, cutoff: string) =>
  Date.parse(at) < Date.parse(cutoff);

export const preparationStopped = "The preparation stopped. Try again.";
/** For topics stored by an earlier version of the app. */
export const preparationOutdated =
  "The topics come from an earlier version of the app. Prepare the course again; the plan is made anew too.";
export const replyStopped: ChatEntry = {
  from: "app",
  text: "The reply did not arrive.",
};

/** The chat without the app's note at its end that a reply failed. */
export const withoutFailure = (chat: ChatEntry[]): ChatEntry[] =>
  chat.at(-1)?.from === "app" ? chat.slice(0, -1) : chat;

/**
 * Where the Student is in a topic: trying a task before the chapter, reading
 * it, having read it, or having solved a task without help.
 */
export type TopicStep = "try" | "chapter" | "read" | "solved";
export const topicStopped = "Your tutor stopped working. Try again.";
/** Of a first try whose task is withheld: see `tasks.material_ids`. */
export const taskWithheld =
  "This task may come from an exam that you now keep for the end. Try again for another one.";

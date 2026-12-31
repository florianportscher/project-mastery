import type { ChatEntry, TaskView } from "@/features/tutoring/types";

/** How long a preparation may go without a sign of life. */
const PREPARATION_LEASE_MS = 15 * 60_000;
/** The same for one reply, whose model call ends after 170 seconds. */
const REPLY_LEASE_MS = 5 * 60_000;
/** The same for a start by itself: the calls about a long file may outlast the countdown. */
const START_LEASE_MS = 2 * 60_000;

const ago = (ms: number, now: number) => new Date(now - ms).toISOString();

/** Work untouched since before this time has died and may start again. */
export const preparationCutoff = (now = Date.now()) =>
  ago(PREPARATION_LEASE_MS, now);
export const replyCutoff = (now = Date.now()) => ago(REPLY_LEASE_MS, now);
export const startCutoff = (now = Date.now()) => ago(START_LEASE_MS, now);

/** How long the Student has to add files before the preparation starts. */
const COUNTDOWN_MS = 60_000;
/** In `preparations.progress` while files are on their way to the app. */
export const UPLOADING = "uploading";
/** The page says every 20 seconds that they still are. */
const UPLOADING_LEASE_MS = 45_000;

/**
 * When the preparation starts by itself: a while after the last Material was
 * read, or after a file was deleted from a Course that was ready. Not while
 * one is still being uploaded or read, not when the topics are made from just
 * these Materials (`isCurrent`), and not again after the Student said that
 * more files are coming, until a later one is read. An upload or a reading
 * that fails only starts the countdown again.
 */
export function automaticStart(
  materials: ReadonlyArray<{
    isRead: boolean;
    isBeingRead: boolean;
    heartbeatAt: string;
  }>,
  preparation: {
    status: string;
    progress: string | null;
    heartbeat_at: string;
  } | null,
  isCurrent = false,
  now = Date.now(),
): "reading" | "never" | { at: string } {
  if (materials.some(({ isBeingRead }) => isBeingRead)) return "reading";
  const last = Math.max(
    ...materials
      .filter(({ isRead }) => isRead)
      .map(({ heartbeatAt }) => Date.parse(heartbeatAt)),
  );
  if (last === -Infinity || isCurrent) return "never";
  // Also of one that couldn't be read.
  const ended = Math.max(
    ...materials.map(({ heartbeatAt }) => Date.parse(heartbeatAt)),
  );
  const startAfter = (moment: number) => ({
    at: new Date(moment + COUNTDOWN_MS).toISOString(),
  });
  if (preparation?.status === "cleared" && preparation.progress === UPLOADING) {
    const signal = Date.parse(preparation.heartbeat_at);
    if (signal <= ended) return startAfter(ended);
    // Nobody says when an upload breaks off, only when it still goes on.
    const over = signal + UPLOADING_LEASE_MS;
    return now < over ? "reading" : startAfter(over);
  }
  if (preparation?.status === "ready") {
    return startAfter(Math.max(ended, Date.parse(preparation.heartbeat_at)));
  }
  const isOpen =
    preparation === null ||
    (["cleared", "failed"].includes(preparation.status) &&
      Date.parse(preparation.heartbeat_at) < last);
  return isOpen ? startAfter(ended) : "never";
}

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
 * it, explaining it from memory, or solving new tasks. A topic is finished once
 * they solved a task without help (`solved`). They can leave it before that,
 * after the chapter (`read`) or a task solved with help (`helped`), and go on
 * whenever they like.
 */
export type TopicStep =
  "try" | "chapter" | "explain" | "practise" | "read" | "helped" | "solved";

/** The first explanation, and an answer to each time the tutor asks back. */
export const MAX_EXPLANATIONS = 3;

/** Whether the Student can still answer it. */
export const isOpenTask = ({
  answer,
  isGivenUp,
}: Pick<TaskView, "answer" | "isGivenUp">) => answer === null && !isGivenUp;

export const topicStopped = "Your tutor stopped working. Try again.";
/** Of a step whose task is withheld: see `tasks.material_ids`. */
export const taskWithheld =
  "This task may come from an exam that you now keep for the end. Try again for another one.";

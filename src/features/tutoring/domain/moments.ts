import { z } from "zod";
import type { RecordedCall } from "@/lib/ai/recorded-call";
import type { StoryMoment, StoryStep } from "@/lib/run-story";

/**
 * What a Student did in a run and how long they then waited, from the times
 * of its events and calls. A wait begins with what they did and ends with the
 * last thing the tutor gave them before they did something else.
 */

export type Happened = { type: string; data: unknown; at: string };
export type TimedCall = RecordedCall & {
  startedAt: string;
  finishedAt: string | null;
};

const dataSchema = z.object({
  kind: z.string().optional(),
  mark: z.string().optional(),
  with: z.string().optional(),
  verdict: z.string().optional(),
  helped: z.boolean().optional(),
  words: z.number().optional(),
  uncertain: z.number().optional(),
});
type Data = z.infer<typeof dataSchema>;
export const dataOf = ({ data }: Pick<Happened, "data">): Data =>
  dataSchema.safeParse(data).data ?? {};

/** What each event says that a Student did. A new one adds its words here. */
const DID: Record<string, string | ((data: Data) => string)> = {
  topic_opened: (data) =>
    data.with === "chapter"
      ? "Opened the topic and went straight to the chapter"
      : "Opened the topic",
  task_answered: ({ kind }) =>
    kind === "explain"
      ? "Explained the topic from memory"
      : kind === "practise"
        ? "Answered the new task"
        : "Answered the first task",
  try_skipped: "Skipped the first task",
  chapter_requested: "Asked for the chapter",
  passage_marked: ({ mark }) =>
    `Marked a passage${mark ? ` as ${mark}` : " in the chapter"}`,
  chapter_read: "Finished reading the chapter",
  topic_retried: "Pressed “Try again”",
  explanation_begun: "Closed the chapter and began to explain",
  explanation_skipped: "Skipped the explanation",
  chapter_reopened: "Opened the chapter again",
  task_requested: "Asked for a new task",
  task_given_up: "Gave up the task",
  topic_left: "Left the topic",
  new_material_seen: "Looked at the new material",
  briefing_opened: "Began to plan the course",
  message_sent: "Wrote to the tutor",
  reply_requested: "Asked for the reply again",
  plan_confirmed: "Confirmed the plan",
};
/** Those that never start work of the tutor, also while it is busy. */
const NOTES = [
  "chapter_read",
  "explanation_begun",
  "chapter_reopened",
  "task_given_up",
  "topic_left",
  "new_material_seen",
  "plan_confirmed",
];

/** What each event says that the Student got. */
const GOT: Record<string, string> = {
  task_given: "the task",
  answer_checked: "the feedback",
  chapter_written: "the chapter",
  passage_answered: "the answer to the mark",
  tutor_replied: "the reply",
  topic_failed: "an error",
  reply_failed: "an error",
};

const time = (at: string) => new Date(at).getTime();

export type Moment = StoryMoment & Happened;

/** `stepOf` says to which step of the story a call belongs. */
export function momentsOf(
  events: readonly Happened[],
  calls: readonly TimedCall[],
  stepOf: (call: TimedCall) => Pick<StoryStep, "id" | "title">,
): Moment[] {
  const did = events
    .filter(({ type }) => type in DID)
    .toSorted((a, b) => time(a.at) - time(b.at));
  /** Since when nobody waits, or the Student did their last thing. */
  let free: number | null = null;
  return did.map((event, index) => {
    const start = time(event.at);
    const isNote = NOTES.includes(event.type);
    const next = did
      .slice(index + 1)
      .find(({ type }) => !NOTES.includes(type))?.at;
    const isWithin = (at: string) =>
      time(at) >= start && (next === undefined || time(at) < time(next));
    const got = events.filter(({ type, at }) => type in GOT && isWithin(at));
    const started = calls.filter(({ startedAt }) => isWithin(startedAt));
    const end =
      isNote || (got.length === 0 && started.length === 0)
        ? null
        : Math.max(
            ...(got.length > 0
              ? got.map(({ at }) => time(at))
              : started.map((call) => time(call.finishedAt ?? call.startedAt))),
          );
    const meanwhile = calls.filter(
      ({ startedAt, finishedAt }) =>
        free !== null &&
        time(startedAt) < start &&
        time(finishedAt ?? startedAt) > free,
    );
    const words = DID[event.type]!;
    const moment: Moment = {
      ...event,
      did: typeof words === "string" ? words : words(dataOf(event)),
      after: free === null ? null : Math.max(0, start - free) / 1000,
      wait:
        end === null
          ? null
          : {
              seconds: (end - start) / 1000,
              ended: got.length > 0,
              parts: waitParts([start, end], calls, stepOf),
              got: got.map(({ type, at }) => ({
                what: GOT[type]!,
                after: (time(at) - start) / 1000,
              })),
            },
      meanwhile: [...new Set(meanwhile.map((call) => stepOf(call).title))],
    };
    free = end ?? Math.max(free ?? start, start);
    return moment;
  });
}

/** Each stretch of a wait goes to the call that ended it, the rest to the last. */
function waitParts(
  [start, end]: [number, number],
  calls: readonly TimedCall[],
  stepOf: (call: TimedCall) => Pick<StoryStep, "id" | "title">,
) {
  const endOf = (call: TimedCall) =>
    Math.min(end, call.finishedAt ? time(call.finishedAt) : end);
  const during = calls
    .filter((call) => time(call.startedAt) < end && endOf(call) > start)
    .toSorted((a, b) => endOf(a) - endOf(b));
  const parts = new Map<
    string,
    { step: string; title: string; seconds: number }
  >();
  let from = start;
  during.forEach((call, index) => {
    const to = index === during.length - 1 ? end : endOf(call);
    const { id, title } = stepOf(call);
    const part = parts.get(id) ?? { step: id, title, seconds: 0 };
    part.seconds += (to - from) / 1000;
    parts.set(id, part);
    from = to;
  });
  return [...parts.values()];
}

/** What the story tells of them. */
export const storyMoments = (moments: readonly Moment[]): StoryMoment[] =>
  moments.map(({ did, after, wait, meanwhile }) => ({
    did,
    after,
    wait,
    meanwhile,
  }));

/** How long the Student waited for a step in all. */
export const waitedFor = (moments: readonly StoryMoment[], stepId: string) =>
  moments
    .flatMap(({ wait }) => wait?.parts ?? [])
    .filter(({ step }) => step === stepId)
    .reduce((sum, { seconds }) => sum + seconds, 0);

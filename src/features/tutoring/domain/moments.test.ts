import { expect, test } from "vitest";
import { momentsOf, type TimedCall } from "@/features/tutoring/domain/moments";

const at = (seconds: number) =>
  new Date(Date.UTC(2026, 11, 31) + seconds * 1000).toISOString();
const event = (type: string, seconds: number) => ({
  type,
  data: {},
  at: at(seconds),
});
const call = (task: string, from: number, to: number | null): TimedCall => ({
  id: `${task} ${from}`,
  opening: `${task} ${from}`,
  task,
  sent: "",
  answer: null,
  tools: [],
  startedAt: at(from),
  finishedAt: to === null ? null : at(to),
});
const waits = (events: Array<ReturnType<typeof event>>, calls: TimedCall[]) =>
  momentsOf(events, calls, ({ task }) => ({
    id: task,
    title: task,
    isAhead: task === "ahead",
  })).map(({ wait }) => wait);
const part = (step: string, seconds: number) => ({
  step,
  title: step,
  seconds,
});

test("a choice ahead that died is named only where it began", () => {
  const events = [
    event("topic_opened", 0),
    event("task_given", 30),
    event("task_answered", 100),
    event("chapter_written", 160),
  ];
  const calls = [call("try", 1, 29), call("plan", 101, 159)];
  const beside = (ahead: TimedCall) =>
    waits(events, [...calls, ahead]).map((wait) => wait?.beside);
  expect(beside(call("ahead", 2, null))).toEqual([["ahead"], []]);
  // One that is known to have worked on was beside both.
  expect(beside(call("ahead", 2, 120))).toEqual([["ahead"], ["ahead"]]);
});

test("slow tools between two calls are no pause", () => {
  const [wait] = waits(
    [event("task_answered", 100), event("chapter_written", 400)],
    [call("plan", 101, 110), call("plan", 370, 399)],
  );
  expect(wait!.parts).toEqual([part("plan", 300)]);
});

test("a stretch in which nothing ran is a pause, not work", () => {
  const day = 24 * 3600;
  const [wait] = waits(
    [event("task_answered", 100), event("chapter_written", day + 30)],
    [
      call("check", 101, 109),
      // Its process died.
      call("plan", 110, null),
      call("plan", day, day + 10),
      call("write", day + 11, day + 29),
    ],
  );
  expect(wait!.parts).toEqual([
    part("check", 9),
    part("plan", 11),
    {
      step: null,
      title: "Pause: no AI call began or ended",
      seconds: day - 110,
    },
    part("write", 20),
  ]);
});

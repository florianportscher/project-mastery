import { expect, test } from "vitest";
import { workedText } from "@/features/developer/domain/conversation";
import type { CallRecord } from "@/features/developer/types";

const at = (seconds: number) =>
  new Date(Date.UTC(2026, 11, 31) + seconds * 1000).toISOString();
const call = (from: number, to: number | null, finishReason = "tool-calls") =>
  ({
    startedAt: at(from),
    finishedAt: to === null ? null : at(to),
    finishReason: to === null ? null : finishReason,
  }) as CallRecord;

test("the time of tools counts, a day in which nothing ran is a pause", () => {
  expect(workedText([call(0, 10), call(15, 20, "stop")])).toBe("20.0 s");
  // Several slow runs of Python in one answer.
  expect(workedText([call(0, 10), call(270, 280, "stop")])).toBe("4 min 40 s");
  const day = 24 * 3600;
  expect(workedText([call(0, 10), call(day + 10, day + 20, "stop")])).toBe(
    "20.0 s, and a pause of 24 h",
  );
  // Between two messages the Student thinks; no tool ran.
  expect(workedText([call(0, 10, "stop"), call(70, 80, "stop")])).toBe(
    "20.0 s",
  );
});

test("a call without an end doesn't hide the time of the others", () => {
  expect(workedText([call(0, 10), call(12, null), call(60, 65, "stop")])).toBe(
    "17.0 s, 1 call not finished",
  );
  expect(workedText([call(0, null)])).toBe("not finished");
});

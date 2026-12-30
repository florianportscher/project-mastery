import { expect, test } from "vitest";
import { automaticStart, UPLOADING } from "./session";

const at = (second: number) => new Date(second * 1_000).toISOString();
const read = (second: number) => ({
  isRead: true,
  isBeingRead: false,
  heartbeatAt: at(second),
});
const uploading = (second: number) => ({
  status: "cleared",
  progress: UPLOADING,
  heartbeat_at: at(second),
});
const startAt = (
  materials: Parameters<typeof automaticStart>[0],
  preparation: Parameters<typeof automaticStart>[1],
  now: number,
  isCurrent = false,
) => automaticStart(materials, preparation, isCurrent, now * 1_000);

test("an upload holds the start as long as the page says that it goes on", () => {
  expect(startAt([read(30)], uploading(80), 120)).toBe("reading");
  // It broke off, and the Student has the whole countdown.
  expect(startAt([read(30)], uploading(80), 126)).toEqual({ at: at(185) });
  // It arrived and was read.
  expect(startAt([read(30), read(90)], uploading(80), 91)).toEqual({
    at: at(150),
  });
});

test("a reading that fails starts the countdown again", () => {
  const failed = { ...read(200), isRead: false };
  expect(startAt([read(80), failed], null, 201)).toEqual({ at: at(260) });
  // Alone it starts nothing, and neither after "Wait".
  expect(startAt([failed], null, 201)).toBe("never");
  const wait = { status: "cleared", progress: null, heartbeat_at: at(100) };
  expect(startAt([read(80), failed], wait, 201)).toBe("never");
});

test("topics that are there are updated a while after a file came or went", () => {
  const ready = { status: "ready", progress: null, heartbeat_at: at(100) };
  expect(startAt([read(80)], ready, 500, true)).toBe("never");
  expect(startAt([read(80), read(300)], ready, 310)).toEqual({ at: at(360) });
  // One was deleted, which is noted as the last sign of the preparation.
  expect(startAt([read(80)], ready, 110)).toEqual({ at: at(160) });
  // An upload that came to nothing leaves nothing to do.
  expect(startAt([read(30)], uploading(80), 126, true)).toBe("never");
});

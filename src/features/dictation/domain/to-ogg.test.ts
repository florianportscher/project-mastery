// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "vitest";
import { toOgg } from "./to-ogg";

const recording = new Uint8Array(
  readFileSync(path.join(process.cwd(), "e2e/files/dictation.webm")),
);

test("a browser's recording becomes Ogg, with its length", async () => {
  const ogg = await toOgg(recording);
  expect(new TextDecoder().decode(ogg?.audio.slice(0, 4))).toBe("OggS");
  expect(ogg?.seconds).toBeGreaterThan(0.5);
  // What the model gets can be read again, and is as long.
  expect((await toOgg(ogg!.audio))?.seconds).toBeCloseTo(ogg!.seconds, 0);
});

test.each([
  ["nothing", new Uint8Array()],
  ["something else", new TextEncoder().encode("<svg onload=alert(1)>")],
  ["a recording that was cut off at once", recording.slice(0, 40)],
])("%s is no recording", async (_, bytes) => {
  expect(await toOgg(bytes)).toBeNull();
});

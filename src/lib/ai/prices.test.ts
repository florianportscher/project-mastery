import { expect, test, vi } from "vitest";
import { MODEL, TRANSCRIPTION_MODEL } from "./models";
import { AUDIO_PRICES, MODEL_PRICES } from "./prices";

vi.mock("server-only", () => ({}));

test("both models have a price, since every call is priced", () => {
  expect(Object.keys(MODEL_PRICES)).toContain(MODEL);
  expect(Object.keys(AUDIO_PRICES)).toContain(TRANSCRIPTION_MODEL);
});

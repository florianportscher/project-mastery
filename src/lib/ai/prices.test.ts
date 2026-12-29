import { expect, test, vi } from "vitest";
import { MODEL } from "./models";
import { MODEL_PRICES } from "./prices";

vi.mock("server-only", () => ({}));

test("the model has a price, since every call is priced", () => {
  expect(Object.keys(MODEL_PRICES)).toContain(MODEL);
});

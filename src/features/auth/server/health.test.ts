// @vitest-environment node
import { expect, test, vi } from "vitest";

let error: { code?: string; message: string } | null = null;
const query = { select: () => query, limit: async () => ({ error }) };

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ from: () => query }),
}));

const { isDatabaseUp } = await import("./health");

test.each([
  ["an answer", null, true],
  ["a refusal", { code: "42501", message: "permission denied" }, true],
  ["no connection", { message: "fetch failed" }, false],
])("%s means up: %#", async (_case, answer, up) => {
  error = answer;
  expect(await isDatabaseUp()).toBe(up);
});

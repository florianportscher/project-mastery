import { describe, expect, test, vi } from "vitest";
import { BOXES } from "@/features/dev-inspector/domain/tutoring-boxes";
import { describeCalls } from "@/features/dev-inspector/server/tutoring-calls";

vi.mock("server-only", () => ({}));

describe("describeCalls", () => {
  test("every tutoring call shows its instructions and prompt, and uses no tools", () => {
    vi.stubEnv("AI_PROVIDER", "mock");
    const calls = describeCalls(Object.values(BOXES).flatMap((b) => b.calls));
    expect(calls).toHaveLength(11);
    for (const call of calls) {
      expect(call.instructions, call.name).not.toBe("");
      expect(call.samplePrompt, call.name).not.toBe("");
      expect(call.tools, call.name).toEqual([]);
    }
  });
});

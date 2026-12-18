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

  test("the Brief's call lists its three tools and runs the brief task's model", () => {
    vi.stubEnv("AI_PROVIDER", "mock");
    vi.stubEnv("AI_MODEL_BRIEF", "google/gemini-3.5-flash-lite");
    const [brief] = describeCalls(["brief-reply"]);
    expect(brief?.tools).toEqual(["saveBrief", "addNote", "setExamScope"]);
    expect(brief?.model).toBe("google/gemini-3.5-flash-lite");
    expect(brief?.instructions).toContain("saveBrief");
  });
});

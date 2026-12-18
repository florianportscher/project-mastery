import { describe, expect, test, vi } from "vitest";
import { sessionNow } from "@/features/dev-inspector/domain/session-now";
import type { NextStep, SessionFacts } from "@/features/session/server";

vi.mock("server-only", () => ({}));

describe("sessionNow", () => {
  test("lists the KCs of the chapter step with their state", () => {
    const facts = {
      chapter: { id: "c", kcIds: ["a"] },
      course: {
        kcs: [{ id: "a", name: "Limits" }],
        entries: [{ kcId: "a", priority: 3, learned: false }],
        states: new Map([
          [
            "a",
            {
              level: "alone",
              due: "2026-12-20",
              followUp: "short",
              wrongInARow: 0,
              untestable: false,
            },
          ],
        ]),
      },
    } as unknown as SessionFacts;
    const next: NextStep = {
      step: { kind: "chapter", chapterId: "c" },
      needs: [],
    };
    expect(sessionNow(facts, next)).toEqual({
      step: "The chapter",
      kcs: [
        {
          name: "Limits",
          priority: 3,
          level: "alone",
          due: "2026-12-20",
          followUp: "short",
        },
      ],
    });
  });
});

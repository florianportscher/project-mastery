// @vitest-environment node
// The Brief handler when the AI is busy, and a Brief finished before the map.
// Shared setup and helpers: handler-testing.ts.
import { MockLanguageModelV4 } from "ai/test";
import { expect, test, vi } from "vitest";
import { mockTextModel, mockToolModel, useMockModels } from "@/lib/ai/testing";
import type { Supabase } from "@/lib/supabase/types";
import {
  COURSE,
  EXAM_2024,
  STUDENT,
  db,
  post,
  send,
  stored,
  userMessage,
} from "./handler-testing";

vi.mock("server-only", () => ({}));

const rateLimit = (message: string) =>
  Object.assign(new Error(message), { name: "GatewayRateLimitError" });

test("a rate limit is waited out, and the reply follows", async () => {
  const answer = mockTextModel("Here I am.");
  let calls = 0;
  useMockModels({
    brief: new MockLanguageModelV4({
      doStream: async (options) => {
        if (calls++ === 0) throw rateLimit("Too many. Retry after 0s.");
        return answer.doStream(options);
      },
    }),
  });

  const response = await post({
    courseId: COURSE,
    message: userMessage("Hello"),
  });
  const raw = await response.text();

  expect(calls).toBe(2);
  expect(raw).toContain('"type":"data-busy"');
  expect(raw).not.toContain('"type":"error"');
  expect(stored().at(-1)?.text).toBe("Here I am.");
});

test("a rate limit that outlasts the budget is today's error", async () => {
  useMockModels({
    brief: new MockLanguageModelV4({
      doStream: async () => {
        throw rateLimit("Too many. Retry after 200s.");
      },
    }),
  });

  const reply = await send({ courseId: COURSE, message: userMessage("Hello") });

  expect(reply.error).toBe(
    "The AI is busy right now. Please try again in a moment.",
  );
});

test("a Brief finished before the build takes the exam answer after it", async () => {
  db.tables.knowledge_map_builds.length = 0;
  db.tables.exams.length = 0;
  db.tables.briefs.push({
    course_id: COURSE,
    owner: STUDENT,
    exam_date: "2026-12-03",
    goal: "pass",
    open_book: false,
    formula_sheet: false,
    calculator: true,
    scope_confirmed: true,
    notes: null,
  });
  const { openBrief } = await import("./brief-store");
  await openBrief(db as unknown as Supabase, COURSE);
  expect(stored()).toHaveLength(1);

  // The map is built and found an exam.
  db.tables.knowledge_map_builds.push({
    course_id: COURSE,
    owner: STUDENT,
    status: "built",
  });
  db.tables.exams.push({
    id: EXAM_2024,
    owner: STUDENT,
    course_id: COURSE,
    name: "Old exam 2024",
    position: 0,
    confirmed: null,
    asked: false,
    reserved: false,
  });
  await openBrief(db as unknown as Supabase, COURSE);
  expect(stored().at(-1)?.text).toContain("Old exam 2024");

  useMockModels({
    brief: mockToolModel(
      [[{ toolName: "saveBrief", input: { examIds: ["E1"] } }]],
      "Noted.",
    ),
  });
  await send({ courseId: COURSE, message: userMessage("Yes, it is one.") });

  expect(db.tables.exams[0]).toMatchObject({ confirmed: true, asked: true });
});

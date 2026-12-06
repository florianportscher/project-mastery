// @vitest-environment node
// A part's expected answer (#534): stored with the part when `ask` runs, and
// sent to the client only in the grade. Shared setup: handler-testing.ts.
import { randomUUID } from "node:crypto";
import { expect, test, vi } from "vitest";
import { mockToolModel, useMockModels } from "@/lib/ai/testing";
import {
  COURSE,
  MAP,
  db,
  post,
  seedMap,
  submitMessage,
  userMessage,
} from "./handler-testing";

vi.mock("server-only", () => ({}));

test("a part's expected points are stored, and reach the client only in the grade", async () => {
  seedMap();
  useMockModels({
    chat: mockToolModel(
      [
        [
          {
            toolName: "ask",
            input: {
              leadIn: "",
              parts: [
                {
                  expected: ["Mass flow."],
                  form: "short",
                  options: null,
                  prompt: "What drives thrust?",
                  kcId: MAP.thrust,
                },
              ],
              prompt: "A jet engine.",
            },
          },
        ],
      ],
      "",
    ),
  });
  const chatId = randomUUID();
  const asked = await post({
    chatId,
    courseId: COURSE,
    message: userMessage("Quiz me"),
  });
  const askedText = await asked.text();
  expect(db.tables.question_parts.map((part) => part.expected)).toEqual([
    ["Mass flow."],
  ]);
  expect(askedText).toContain("What drives thrust?");
  expect(askedText).not.toContain("Mass flow.");

  useMockModels({
    chat: mockToolModel(
      [
        [
          {
            toolName: "grade",
            input: {
              results: [{ position: 1, result: "full", note: "Yes." }],
              help: "none",
            },
          },
        ],
      ],
      "Well done.",
    ),
  });
  const graded = await post({
    chatId,
    message: submitMessage(db.tables.questions.at(-1)!.id as string, ["Flow."]),
  });
  expect(await graded.text()).toContain("Mass flow.");
});

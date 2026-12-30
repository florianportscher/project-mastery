import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import type { CallDetail } from "@/features/developer/types";

// It starts workflows, which do not load in jsdom.
vi.mock("@/features/ingestion/server/actions", () => ({}));
const { CallView } = await import("./call-view");

const call: CallDetail["call"] = {
  id: "c1",
  task: "ingest",
  modelId: "meta/muse-ember-1.1",
  runId: "r1",
  courseId: null,
  effort: "none",
  promptVersion: "abc",
  appCommit: null,
  inputTokens: 100,
  cachedInputTokens: 0,
  outputTokens: 10,
  reasoningTokens: 0,
  costUsd: 0.01,
  gatewayCostUsd: 0.01,
  estimated: false,
  finishReason: "stop",
  failure: null,
  startedAt: "2026-12-29T10:00:00Z",
  finishedAt: "2026-12-29T10:00:01Z",
};

const request = {
  instructions: "Transcribe the pages.",
  outputSchema: { type: "object" },
  messages: [
    {
      role: "user",
      content: [
        { type: "text", text: "Sent page text" },
        {
          type: "file",
          mediaType: "image/jpeg",
          data: { bytes: 2048, sha256: "x" },
        },
      ],
    },
  ],
};

const answered = (text: string) => ({
  steps: [{ finishReason: "stop", content: [{ type: "text", text }] }],
});

const show = (
  contents: CallDetail["contents"],
  failure: string | null = null,
  names: Record<string, string> = {},
) =>
  render(
    <CallView
      detail={{ call: { ...call, failure }, contents, text: null, names }}
    />,
  );

/** The closed covers an element is under: none when a reader sees it. */
const cover = (text: RegExp) =>
  screen
    .getAllByText(text)
    .map((element) => element.closest("details")?.textContent ?? null);

test("an answer shows teaching content and covers everything else", () => {
  show({
    request,
    response: answered(
      JSON.stringify({
        notes: "Vectors are rows",
        units: [
          { label: "heading", markdown: "Chapter one" },
          { label: "content", markdown: "A definition" },
          { label: "heading", markdown: "Exam task 3" },
          { label: "exercise", markdown: "A task" },
          { label: "solution", markdown: "The result" },
          { label: "Solution", markdown: "Another result" },
        ],
        pictures: [{ pageNumber: 1, description: "The solved graph" }],
      }),
    ),
  });

  // The first match is the readable answer, the last the raw record.
  expect(cover(/A definition/)[0]).toBeNull();
  expect(cover(/Chapter one/)[0]).toBeNull();
  expect(cover(/Exam task 3/)[0]).toContain("Heading is covered.");
  expect(cover(/Another result/)[0]).toContain("Solution is covered.");
  for (const text of [/Vectors are rows/, /The solved graph/]) {
    expect(cover(text)[0]).toContain("The rest of the answer is covered.");
  }
  expect(cover(/A task/)[0]).toContain("Exercise is covered.");
  expect(cover(/The result/)[0]).toContain("Solution is covered.");
  for (const text of [/A definition/, /The result/]) {
    expect(cover(text).at(-1)).toContain("The raw record");
  }
});

test("what was sent is covered, the instructions are not marked as such", () => {
  show({ request, response: null });

  expect(cover(/Sent page text/)[0]).toContain("The course content");
  expect(screen.getByText("File: image/jpeg, 2 KB")).toBeInTheDocument();
  expect(cover(/Transcribe the pages/)[0]).not.toContain("is covered");
});

test("a cut-off or invalid answer is covered as a whole", () => {
  show({ request, response: answered('{"units":[{"markdown":"The resu') });
  expect(cover(/The resu/)[0]).toContain("unfinished or invalid answer");
});

test("an answer of the wrong form is covered as a whole, even a readable one", () => {
  const units = [{ label: "content", markdown: "A definition" }];
  show(
    { request, response: answered(JSON.stringify({ units })) },
    "Error: No object generated",
  );
  expect(cover(/A definition/)[0]).toContain("unfinished or invalid answer");
});

test("plain text and tool calls are covered", () => {
  show({
    request: { prompt: "Hi" },
    response: {
      steps: [
        {
          content: [
            { type: "text", text: "It is 42" },
            { type: "tool-call", input: { answer: "It is 43" } },
          ],
        },
      ],
    },
  });
  expect(cover(/It is 42/)[0]).toContain("Its answer is covered.");
  expect(cover(/It is 43/)[0]).toContain("Its answer is covered.");
});

test("what a broken-off call had received is covered too", () => {
  show({
    request,
    response: { text: '{"units":[', reasoning: "The result must be 4" },
  });
  expect(cover(/The result must be 4/)[0]).toContain("Its reasoning");
});

test("a call whose contents are gone says so and keeps its cost", () => {
  show(null);
  expect(screen.getByText(/is gone/)).toBeInTheDocument();
  expect(screen.getByLabelText("Facts")).toHaveTextContent("$0.0100");
});

test("a structured answer shows titles, tables and what numbers stand for", () => {
  const topics = [{ title: "Averages", terms: ["mean", "mode"] }];
  const placed = [
    { question: 1, topic: 2 },
    { question: 2, topic: null },
  ];
  show(
    { request, response: answered(JSON.stringify({ topics, placed })) },
    null,
    {
      "topic 2": "Averages of data",
      "question 2": "Find the mode",
    },
  );
  expect(screen.getByText("Averages")).toBeInTheDocument();
  const table = screen.getByRole("table", { hidden: true });
  // The same number is another thing in another column.
  expect(table).toHaveTextContent("12 Averages of data");
  expect(table).toHaveTextContent("2 Find the modenone");
});

test("one press uncovers everything, and another covers it again", () => {
  show({ request, response: answered("{}") });
  expect(cover(/Sent page text/)[0]).toContain("is covered");

  fireEvent.click(screen.getByRole("button", { name: "Uncover everything" }));
  expect(cover(/Sent page text/)[0]).toBeNull();
  expect(screen.queryByText(/is covered/)).not.toBeInTheDocument();

  fireEvent.click(
    screen.getByRole("button", { name: "Cover solutions again" }),
  );
  expect(cover(/Sent page text/)[0]).toContain("is covered");
});

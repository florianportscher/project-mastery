import { render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import type { CallDetail } from "@/features/developer/types";

// It starts workflows, which do not load in jsdom.
vi.mock("@/features/ingestion/server/actions", () => ({}));
const { CallView } = await import("./call-view");

const call: CallDetail["call"] = {
  id: "c1",
  task: "ingest",
  modelId: "meta/muse-ember",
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

const show = (response: CallDetail["contents"]) =>
  render(<CallView detail={{ call, contents: response }} />);

/** The closed covers an element is under: none when a reader sees it. */
const cover = (text: RegExp) =>
  screen
    .getAllByText(text)
    .map((element) => element.closest("details")?.textContent ?? null);

test("an answer is readable, with exercises and solutions covered", () => {
  show({
    request,
    response: answered(
      JSON.stringify({
        units: [
          { label: "content", markdown: "A definition" },
          { label: "exercise", markdown: "A task" },
          { label: "solution", markdown: "The result" },
        ],
      }),
    ),
  });

  // The first match is the readable answer, the last the raw record.
  expect(cover(/A definition/)[0]).toBeNull();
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

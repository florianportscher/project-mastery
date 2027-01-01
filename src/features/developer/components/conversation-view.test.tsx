import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import type { CallDetail, Conversation } from "@/features/developer/types";
import type { Json } from "@/lib/supabase/database.types";

// It starts workflows, which do not load in jsdom.
vi.mock("@/features/ingestion/server/actions", () => ({}));
const { ConversationView } = await import("./conversation-view");
const { CallRecordView } = await import("./call-record-view");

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

const showAll = (
  calls: Conversation["calls"],
  names: Record<string, string> = {},
) => render(<ConversationView conversation={{ calls, text: null, names }} />);
const show = (
  contents: CallDetail["contents"],
  failure: string | null = null,
  names: Record<string, string> = {},
) =>
  showAll(
    [
      {
        call: { ...call, failure },
        contents,
        after: null,
        again: false,
        known: 0,
      },
    ],
    names,
  );

/** The closed cover an element is under: none when a reader sees it. */
const cover = (text: RegExp) =>
  screen.getAllByText(text).map((element) => {
    let at = element.closest("details");
    while (at && !at.querySelector("summary")!.textContent.match(/is covered/))
      at = at.parentElement!.closest("details");
    return at?.textContent ?? null;
  });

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

  expect(cover(/A definition/)[0]).toBeNull();
  expect(cover(/Chapter one/)[0]).toBeNull();
  expect(cover(/Exam task 3/)[0]).toContain("Heading is covered.");
  expect(cover(/Another result/)[0]).toContain("Solution is covered.");
  for (const text of [/Vectors are rows/, /The solved graph/]) {
    expect(cover(text)[0]).toContain("The rest of the answer is covered.");
  }
  expect(cover(/A task/)[0]).toContain("Exercise is covered.");
  expect(cover(/The result/)[0]).toContain("Solution is covered.");
});

test("what was sent is covered, the instructions are not marked as such", () => {
  show({ request, response: null });

  expect(cover(/Sent page text/)[0]).toContain("The course content");
  expect(screen.getByText("File: image/jpeg, 2 KB")).toBeInTheDocument();
  expect(cover(/Transcribe the pages/)[0]).toBeNull();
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
            {
              type: "tool-call",
              toolCallId: "t",
              toolName: "plan",
              input: { answer: "It is 43" },
            },
          ],
        },
      ],
    },
  });
  for (const text of [/It is 42/, /It is 43/]) {
    expect(cover(text)[0]).toContain("Its answer, which asks for plan, is");
  }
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

const python = { toolCallId: "t1", toolName: "python" };
const asked = [
  { type: "reasoning", text: "I count." },
  { type: "text", text: "Let me count" },
  { type: "tool-call", ...python, input: { code: "print(\n2 + 2)" } },
];
const start = { role: "user", content: "THE TOPIC\nMean of all" };
const later = [
  start,
  { role: "assistant", content: asked },
  {
    role: "tool",
    content: [
      {
        type: "tool-result",
        ...python,
        output: { type: "text", value: "PRINTED 4" },
      },
    ],
  },
];
const turn = (
  id: string,
  messages: Json[],
  content: Json[] | null,
  place: Partial<Conversation["calls"][number]> = {},
): Conversation["calls"][number] => ({
  call: { ...call, id },
  contents: {
    request: { instructions: "Teach.", messages },
    response: content && { steps: [{ content }] },
  },
  after: null,
  again: false,
  known: 0,
  ...place,
});

test("a conversation shows each message, tool and result once, in order", () => {
  const second = turn("c2", later, [{ type: "text", text: "It is 4" }], {
    after: "c1",
    known: 2,
  });
  second.call = { ...second.call, inputTokens: 180 };
  showAll([
    turn("c1", [start], asked),
    second,
    turn(
      "c3",
      [
        ...later,
        { role: "assistant", content: [{ type: "text", text: "It is 4" }] },
        { role: "user", content: "Say it shorter" },
      ],
      [{ type: "text", text: "Four" }],
      { after: "c2", known: 4 },
    ),
  ]);

  for (const text of [
    /Mean of all/,
    /Let me count/,
    /PRINTED 4/,
    /It is 4/,
    /Say it shorter/,
    /I count/,
    /^Teach/,
  ]) {
    expect(screen.getAllByText(text)).toHaveLength(1);
    if (String(text) !== "/^Teach/") {
      expect(cover(text)[0]).toContain("is covered");
    }
  }
  // The result stands with the call that asked for it, the code as it is.
  const first = screen.getByRole("listitem", { name: "Call 1" });
  expect(first).toHaveTextContent("PRINTED 4");
  expect(first.querySelector("pre + div, pre")).toBeInTheDocument();
  expect(first).toHaveTextContent("print( 2 + 2)");
  const next = screen.getByRole("listitem", { name: "Call 2" });
  expect(next).toHaveTextContent("80 new, 180 in, none cached");
  expect(next).toHaveTextContent("$0.0100");
  expect(screen.getByRole("listitem", { name: "Call 3" })).toHaveTextContent(
    "Then it was told",
  );
  const facts = screen.getByLabelText("Facts");
  expect(facts).toHaveTextContent("3 calls");
  expect(facts).toHaveTextContent("$0.0300");
});

test("a second try says why, and a result that nobody was sent is missed", () => {
  const failed = turn("c1", [start], null);
  failed.call = { ...failed.call, failure: "Timeout" };
  const cutOff = turn("c2", [start], asked, {
    after: "c1",
    again: true,
    known: 1,
  });
  cutOff.call = { ...cutOff.call, promptVersion: "def" };
  cutOff.contents!.request = { instructions: "Be kind.", messages: [start] };
  showAll([failed, cutOff]);

  expect(screen.getByRole("alert")).toHaveTextContent("Timeout");
  const again = screen.getByRole("listitem", { name: "Call 2" });
  expect(again).toHaveTextContent(
    "the messages of call 1, which failed, sent once more without its answer",
  );
  expect(again).toHaveTextContent("prompt version def");
  expect(again).toHaveTextContent("Its instructions are different now");
  expect(again).toHaveTextContent("The record holds no result");
  expect(screen.getAllByText(/Mean of all/)).toHaveLength(1);
});

test("a request sent once more claims nothing about the first answer", () => {
  showAll([
    turn("c1", [start], [{ type: "text", text: "No problems" }]),
    turn("c2", [start], [{ type: "text", text: "None" }], {
      after: "c1",
      again: true,
      known: 1,
    }),
  ]);
  expect(screen.getByRole("listitem", { name: "Call 2" })).toHaveTextContent(
    "the messages of call 1, sent once more without its answer",
  );
  expect(screen.queryByText(/not used/)).not.toBeInTheDocument();
});

test("a result stays where it was sent when the call that asked is gone", () => {
  const second = { toolCallId: "t2", toolName: "python" };
  const result = (tool: object, value: string) => ({
    role: "tool",
    content: [
      { type: "tool-result", ...tool, output: { type: "text", value } },
    ],
  });
  const lost = turn("c2", [], null);
  showAll([
    turn("c1", [start], asked),
    { ...lost, contents: null },
    turn(
      "c3",
      [
        ...later,
        {
          role: "assistant",
          content: [
            { type: "tool-call", ...second, input: { code: "print(5)" } },
          ],
        },
        result(second, "PRINTED 5"),
      ],
      [{ type: "text", text: "Nine" }],
      { after: "c1", known: 2 },
    ),
  ]);
  expect(screen.getAllByText(/PRINTED 4/)).toHaveLength(1);
  const third = screen.getByRole("listitem", { name: "Call 3" });
  expect(third).toHaveTextContent("PRINTED 5");
  expect(third).not.toHaveTextContent("PRINTED 4");
  expect(cover(/PRINTED 5/)[0]).toContain("What was added is covered");
});

test("a line in capitals of an exam stays covered, our headings don't", () => {
  const exam =
    "PAGES\n[p. 1]\n\nSHOW THAT THE RANK IS TWO\nA proof.\n\nTHE RESULT IS FOUR";
  show({
    request: { messages: [{ role: "user", content: exam }] },
    response: null,
  });
  for (const text of [/show that the rank/i, /the result is four/i]) {
    for (const covered of cover(text)) expect(covered).toContain("is covered");
  }
  expect(screen.getByText("What it was sent: pages")).toBeInTheDocument();
});

test("the raw record of a call is covered, and says when it is gone", () => {
  const detail = { call, contents: { request, response: null } };
  const { rerender } = render(<CallRecordView detail={detail} />);
  expect(cover(/Sent page text/)[0]).toContain("The raw record");
  rerender(<CallRecordView detail={{ call, contents: null }} />);
  expect(screen.getByText(/It is gone/)).toBeInTheDocument();
});

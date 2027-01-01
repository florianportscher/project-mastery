import { beforeEach, expect, it, vi } from "vitest";
import { trace } from "./trace";

const RUN = "aaaaaaaa-c000-4000-8000-000000000001";
const CALL = "aaaaaaaa-0000-4000-8000-0000000000c1";

const { local, staging } = vi.hoisted(() => ({
  local: vi.fn<(query: string) => Promise<object[]>>(),
  staging: vi.fn<(query: string) => Promise<object[]>>(),
}));
vi.mock("./supabase", () => ({ runSql: local }));
vi.mock("./staging", () => ({ readStaging: staging }));

const usage = {
  id: CALL,
  task: "cut_topics",
  run_kind: "prepare",
  failure: null,
  cost_usd: "0.005",
  created_at: "2026-12-20T10:01:00Z",
  finished_at: null,
};
const event = (type: string, minute: number, data: object) => ({
  type,
  run_kind: "prepare",
  data,
  created_at: `2026-12-20T10:0${minute}:00Z`,
});
const contents = {
  call_id: CALL,
  request: {
    instructions: "Make topics.",
    outputSchema: { type: "object" },
    prompt: "MATERIAL: Script\n\n[1] p. 1, content\nThe mean.",
  },
  response: {
    steps: [
      {
        content: [
          {
            type: "text",
            text: '{"place":"","plan":[],"topics":[{"title":"Mean","question":"What?","passages":[{"from":1,"to":1}],"terms":[]}],"aside":[]}',
          },
        ],
      },
    ],
  },
};

const place = { document: "D1", from: 1, to: 1, pageFrom: 1, pageTo: 1 };
const map = {
  documents: [{ id: "D1", materialId: "m1", name: "Script" }],
  parts: [
    {
      id: "P1",
      title: "Lecture 1",
      kind: "teaching",
      place: { ...place, to: 2, pageTo: 2 },
      aside: [],
      copies: [],
      repeats: null,
      calls: { cut_topics: [CALL] },
    },
  ],
  topics: [
    {
      id: "t1",
      part: "P1",
      title: "Mean",
      question: "What?",
      terms: [],
      places: [place],
    },
  ],
  questions: [
    {
      id: "q1",
      part: "P1",
      label: "Exercise 1",
      asks: "Find a path",
      points: null,
      place: { ...place, from: 2, to: 2, pageFrom: 2, pageTo: 2 },
      topic: null,
      announced: null,
      solutions: [],
    },
  ],
  announced: [{ id: "a1", title: "Testing", after: "P1" }],
  calls: {},
};
let stored: Array<{ content: string }> = [];

beforeEach(() => {
  stored = [];
  const answer = (query: string) => {
    if (query.includes("public.ai_call_contents")) return [contents];
    if (query.includes("public.course_files")) return stored;
    if (query.includes("public.events")) {
      return [
        event("preparation_started", 0, { materials: ["Script"] }),
        event("preparation_finished", 2, { topics: 1 }),
      ];
    }
    return query.includes("public.ai_usage") ? [usage] : [];
  };
  local.mockReset().mockImplementation(async (query) => answer(query));
  staging.mockReset().mockImplementation(async (query) => answer(query));
});

it("explains a run with the calls of each step", async () => {
  const text = await trace([RUN]);
  expect(text).toContain("→ attempt 1, 2026-12-20 10:00: ready, 1 topics");
  expect(text).toContain("flowchart");
  expect(text).toMatch(new RegExp(`- ${CALL} {2}.*→ 1 topic · \\$0.0050`));
  expect(staging).not.toHaveBeenCalled();
});

it("prints one call with what its numbers stand for", async () => {
  const usual = local.getMockImplementation()!;
  const prompt = "TOPICS\n1. Mean: What?\n\nQUESTIONS\n1. (a): Compute it";
  local.mockImplementation(async (query) =>
    query.includes("public.ai_call_contents")
      ? [{ ...contents, request: { ...contents.request, prompt } }]
      : (await usual(query)).map((row) => ({
          ...row,
          task: "place_questions",
        })),
  );
  const text = await trace(["call", CALL]);
  expect(text).toContain("Make topics.");
  expect(text).toContain("topic 1: Mean: What?");
  expect(text).toContain("question 1: (a): Compute it");
});

it("lists where every piece of a Material went, and one topic", async () => {
  stored = [{ content: JSON.stringify(map) }];
  const text = await trace([RUN, "materials"]);
  expect(text).toContain("## P1 Lecture 1 (teaching, p. 1-2)");
  expect(text).toMatch(/p\. 1 +→ t1 Mean/);
  expect(text).toMatch(/p\. 2 +q1 Exercise 1: Find a path → NO TOPIC/);
  expect(text).toContain("# Announced, but not uploaded\nTesting");
  const topic = await trace([RUN, "topic", "t1"]);
  expect(topic).toContain(`made by: cut_topics ${CALL}`);
  expect(topic).toContain("Script, p. 1 (D1.1-1)");
  await expect(trace([RUN, "topic", "t2"])).rejects.toThrow("t1 to t1");
});

it("reads staging only when asked to", async () => {
  await trace([RUN, "--staging"]);
  expect(staging).toHaveBeenCalled();
  expect(local).not.toHaveBeenCalled();
});

it("refuses anything that is no id before it queries", async () => {
  await expect(trace(["x' or true --"])).rejects.toThrow("is no id");
  await expect(trace(["call", "1"])).rejects.toThrow("is no id");
  expect(local).not.toHaveBeenCalled();
});

it("says so when the topics are not stored", async () => {
  await expect(trace([RUN, "materials"])).rejects.toThrow("finished");
  await expect(trace([RUN, "nonsense"])).rejects.toThrow('no "nonsense"');
});

it("knows a preparation that stopped before its first call", async () => {
  const usual = local.getMockImplementation()!;
  local.mockImplementation(async (query) =>
    query.includes("public.events") ? usual(query) : [],
  );
  expect(await trace([RUN])).toContain("A preparation turns the materials");
});

it("prints what arrived of a call that broke off, and what tools gave", async () => {
  const usual = local.getMockImplementation()!;
  const answerWith = (response: object) =>
    local.mockImplementation(async (query) =>
      query.includes("public.ai_call_contents")
        ? [{ ...contents, response }]
        : usual(query),
    );
  answerWith({ reasoning: "First I", text: '{"topics":[{"ti' });
  const broken = await trace(["call", CALL]);
  expect(broken).toContain("(reasoning) First I");
  expect(broken).toContain('{"topics":[{"ti');

  answerWith({
    steps: [
      { content: [{ type: "tool-result", toolName: "python", output: "4" }] },
      { content: [{ type: "text", text: "{}" }] },
    ],
  });
  expect(await trace(["call", CALL])).toContain("(python gave back) 4");
});

it("doesn't pass the latest topics off as those of an earlier attempt", async () => {
  const usual = local.getMockImplementation()!;
  local.mockImplementation(async (query) => {
    const rows = await usual(query);
    return query.includes("public.events")
      ? [...rows, event("preparation_started", 5, { materials: ["Script"] })]
      : rows;
  });
  await expect(trace([RUN, "materials", "--attempt", "1"])).rejects.toThrow(
    "only of the latest",
  );
});

/** A chapter's plan that ran Python, and was then asked for a shorter one. */
const topicRun = () => {
  const code = "print(2 + 2)";
  const ask = { role: "user", content: "THE TOPIC\nMean" };
  const tool = { toolCallId: "t1", toolName: "python" };
  const wants = [{ type: "tool-call", ...tool, input: { code } }];
  const second = CALL.replace("c1", "c2");
  const row = (id: string, minute: number) => ({
    ...usage,
    id,
    task: "chapter_plan",
    run_kind: "topic",
    created_at: `2026-12-20T10:0${minute}:10Z`,
    finished_at: `2026-12-20T10:0${minute}:20Z`,
  });
  const results = [
    {
      type: "tool-result",
      ...tool,
      output: { type: "text", value: "It is 4" },
    },
  ];
  const held = [
    {
      call_id: CALL,
      request: { messages: [ask] },
      response: { steps: [{ content: wants }] },
    },
    {
      call_id: second,
      request: {
        messages: [
          ask,
          { role: "assistant", content: wants },
          { role: "tool", content: results },
        ],
      },
      response: { steps: [{ content: [{ type: "text", text: "The plan" }] }] },
    },
  ];
  local.mockImplementation(async (query) => {
    if (query.includes("public.ai_call_contents")) {
      return held.filter(
        ({ call_id }) => query.includes(" in (") || query.includes(call_id),
      );
    }
    return query.includes("public.events")
      ? [
          { ...event("try_skipped", 0, {}), run_kind: "topic" },
          { ...event("chapter_written", 2, { words: 9 }), run_kind: "topic" },
        ]
      : [row(CALL, 1), row(second, 1)];
  });
  return { second, code };
};

it("tells a topic with its waits, and calls that go on in one line", async () => {
  const { second } = topicRun();
  const text = await trace([RUN]);
  expect(text).toContain("The student waited 2 min of 2 min");
  expect(text).toContain("(The chapter, chapter_plan)");
  expect(text).toMatch(new RegExp(`- ${CALL} \\+ ${second} .*→ 2 words`));
});

it("prints tools and what they gave in what a call was sent", async () => {
  const { second, code } = topicRun();
  const text = await trace(["call", second]);
  const [, sent = ""] = text.split("## What went in");
  expect(sent).toContain(`(asks the tool python) ${code}`);
  expect(sent).toContain("(python gave back) It is 4");
});

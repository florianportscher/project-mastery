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
  task: "map_part",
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
    prompt: "THE SECTIONS OF THIS PART\n\nS1 Mean (Script p. 1, lecture)",
  },
  response: {
    steps: [
      {
        content: [
          {
            type: "text",
            text: '{"topics":[{"title":"Mean","question":"What?","sections":["S1"]}]}',
          },
        ],
      },
    ],
  },
};

beforeEach(() => {
  const answer = (query: string) => {
    if (query.includes("public.ai_call_contents")) return [contents];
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
  expect(text).toMatch(
    new RegExp(`- ${CALL} {2}.*→ 1 draft topic · \\$0.0050`),
  );
  expect(staging).not.toHaveBeenCalled();
});

it("prints one call with what its ids stand for", async () => {
  const text = await trace(["call", CALL]);
  expect(text).toContain("Make topics.");
  expect(text).toContain("S1: Mean");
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
  expect(await trace(["call", CALL])).toContain('"toolName": "python"');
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

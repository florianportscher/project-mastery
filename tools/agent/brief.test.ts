import { describe, expect, it } from "vitest";
import {
  dueLines,
  type Milestone,
  observationsSince,
  openObservations,
  type Observation,
  parseNow,
  planMilestones,
} from "./brief";

const roadmap = `# Roadmap

## Now

1. **Improve tutoring.** On real courses.
   - Done when: three sessions rated 4 or 5.
2. **Second goal.** Text.
   - Done when: Not set yet.

## Later

3. **Paid plan.** Later.
   - Done when: x.
`;

describe("parseNow", () => {
  it("reads each Now item's bold name and done-when, nothing below Now", () => {
    expect(parseNow(roadmap)).toEqual([
      { name: "Improve tutoring", doneWhen: "three sessions rated 4 or 5." },
      { name: "Second goal", doneWhen: "Not set yet." },
    ]);
  });
});

describe("planMilestones", () => {
  const m = (number: number, title: string, rest: Partial<Milestone> = {}) =>
    ({
      number,
      title,
      description: "",
      state: "open",
      openIssues: 0,
      closedIssues: 0,
      ...rest,
    }) as Milestone;

  it("creates, updates, reopens and closes to match Now", () => {
    expect(
      planMilestones(parseNow(roadmap), [
        m(1, "Improve tutoring", { description: "old" }),
        m(2, "Second goal", { description: "Not set yet.", state: "closed" }),
        m(3, "Gone goal"),
        m(4, "Old closed", { state: "closed" }),
      ]),
    ).toEqual([
      {
        number: 1,
        title: "Improve tutoring",
        description: "three sessions rated 4 or 5.",
      },
      { number: 2, title: "Second goal", state: "open" },
      { number: 3, title: "Gone goal", state: "closed" },
    ]);
    expect(planMilestones(parseNow(roadmap), [])).toHaveLength(2);
  });
});

describe("dueLines", () => {
  it("marks each routine due past its threshold, with its command", () => {
    const lines = dueLines({
      now: "2026-12-20T10:00:00Z",
      retro: "2026-12-06",
      reality: "2026-12-10",
      mergedSinceReality: 15,
      garden: "2026-11-23",
      codeChangedSinceGarden: false,
      readme: "2026-12-01T00:00:00Z",
      featsSinceReadme: 10,
    });
    expect(lines[0]).toMatch(/14 days ago: due, run \/retro/);
    expect(lines[1]).toMatch(/15 PRs merged since: due, run \/reality-check/);
    expect(lines[2]).toMatch(/no code changed since$/);
    expect(lines[3]).toMatch(/: due, run \/showcase/);
  });
});

describe("observations", () => {
  const o = (number: number, rest: Partial<Observation>): Observation => ({
    number,
    title: "Tutoring: x",
    state: "OPEN",
    createdAt: "2026-11-01T00:00:00Z",
    closedAt: null,
    labels: ["observation"],
    comments: [],
    ...rest,
  });
  const obs = [
    o(1, { labels: ["observation", "to-test"] }),
    o(2, { title: "Map build: y" }),
    o(3, { state: "CLOSED", closedAt: "2026-11-25T00:00:00Z" }),
    o(4, {
      comments: [
        {
          body: "Came back after #462 in case c",
          createdAt: "2026-11-26T00:00:00Z",
        },
      ],
    }),
    o(5, { createdAt: "2026-11-27T00:00:00Z" }),
  ];

  it("counts open ones per title prefix", () => {
    expect(openObservations(obs)).toBe("Tutoring 3 (1 to-test), Map build 1");
  });
  it("splits what runs showed since a time", () => {
    expect(observationsSince(obs, "2026-11-20T00:00:00Z")).toEqual({
      gone: [3],
      back: [4],
      fresh: [5],
    });
  });
});

import { describe, expect, test } from "vitest";
import { renderTutorContext } from "@/features/study/ai/context";
import type { RankedItem } from "@/features/study/domain/ranking";
import { UNTAUGHT, type KcRecall } from "@/features/study/domain/replay";
import {
  tutorContext,
  type TutorContextInput,
} from "@/features/study/domain/tutor-context";

const NOW = new Date("2026-11-07T10:00:00Z");
const kc = (id: string) => ({ id, name: `KC ${id}`, assumes: [] });
const topic = (id: string, kcs: string[]) => ({
  id,
  name: `Topic ${id}`,
  centralQuestion: `Why ${id}?`,
  kcs,
});
const taught = (recallToday: number, due = false): KcRecall => ({
  ...UNTAUGHT,
  taught: true,
  learned: true,
  recallToday,
  due,
  nextReview: "2026-11-09",
});

/** A Course of two Topics, t1 (k1, k2) and t2 (k3), in a first session. */
function render(overrides: Partial<TutorContextInput> = {}): string {
  return renderTutorContext(build(overrides));
}

function build(overrides: Partial<TutorContextInput> = {}) {
  const input: TutorContextInput = {
    now: NOW,
    exam: { examDate: "2026-12-07", goal: "pass" },
    language: { name: "German", source: "materials" },
    kcs: [kc("k1"), kc("k2"), kc("k3")],
    anchors: () => [],
    topics: [topic("t1", ["k1", "k2"]), topic("t2", ["k3"])],
    scope: [
      { id: "t1", status: "in_plan", pinnedAt: null },
      { id: "t2", status: "skipped", pinnedAt: null },
    ],
    ranked: [
      {
        kind: "topic",
        topicId: "t1",
        untaught: ["k1", "k2"],
        value: 2,
        effort: 30,
      },
    ],
    recall: new Map(),
    attempts: [],
    session: {
      id: "s1",
      startedAt: "2026-11-07T09:48:00Z",
      plannedMinutes: null,
      questions: [],
      readings: [],
    },
    readings: new Map([["t1", [{ id: "r1", label: "Lecture 1, p. 2" }]]]),
    unseenProblems: [{ kcs: ["k2"] }, { kcs: ["k3"] }],
    topicFacts: new Map([
      [
        "t1",
        {
          buildingTopics: ["Topic t2", "Topic t3"],
          exercises: 6,
          oldExamExercises: 4,
          kcBuildsOn: { k2: ["KC k1"] },
        },
      ],
    ]),
    notes: {
      topics: new Map([
        ["t1", "Mixes up k1 and k2."],
        ["t2", "Never shown."],
      ]),
      memory: "",
      briefNotes: null,
      materialNotes: [],
    },
    openWrongIdeas: [],
    mock: null,
    ...overrides,
  };
  return tutorContext(input);
}

const review = (kcId: string): RankedItem => ({
  kind: "review",
  kcId,
  topicId: "t1",
  value: 1,
  effort: 1,
});

test("a first session proposes the next Topic with its sections, stock and notes", () => {
  const text = render();
  expect(text).toMatch(
    /^<tutor-context>\nToday is 2026-11-07\. The exam is on 2026-12-07, in 30 days\./,
  );
  expect(text).toContain("Running for 12 minutes, no length chosen.");
  expect(text).toContain("No KC checked today.");
  expect(text).toContain("Next Topic: Topic t1 (Topic id t1): Why t1?");
  expect(text).toContain("KCs: KC k1 (KC id k1; new); KC k2 (KC id k2; new)");
  expect(text).toContain("Reading sections: Lecture 1, p. 2 (section id r1)");
  expect(text).toContain("Unseen Problems: 1");
  expect(text).toContain("Later Topics that build on it: Topic t2, Topic t3");
  expect(text).toContain(
    "Exercises that test its KCs: 6, of them from old exams: 4",
  );
  expect(text).toContain("KC k2 builds on: KC k1");
  expect(text).toContain("## Topic notes: Topic t1\nMixes up k1 and k2.");
  expect(text).not.toContain("Never shown.");
  expect(text).not.toContain("## Last session");
});

test("the Exercises line counts all Exercises of the Topic's KCs, also when none test it", () => {
  const text = render({
    topicFacts: new Map([
      [
        "t1",
        {
          buildingTopics: [],
          exercises: 0,
          oldExamExercises: 0,
          kcBuildsOn: {},
        },
      ],
    ]),
  });
  expect(text).toContain(
    "Exercises that test its KCs: 0, of them from old exams: 0",
  );
});

test("open wrong ideas get a section after this session, and none without items", () => {
  expect(render()).not.toContain("Open wrong ideas");
  const text = render({
    openWrongIdeas: [
      {
        kcId: "k1",
        text: "thinks thrust grows with exit area alone",
      },
    ],
  });
  expect(text).toContain(
    "## Open wrong ideas (earlier sessions)\n- KC k1 (KC id k1): thinks thrust grows with exit area alone",
  );
  expect(text.indexOf("## This session")).toBeLessThan(
    text.indexOf("## Open wrong ideas"),
  );
  expect(text.indexOf("## Open wrong ideas")).toBeLessThan(
    text.indexOf("## Proposal"),
  );
});

test("the dates section names the Course language and where it comes from", () => {
  expect(render()).toContain(
    "The Course language is German (the Materials' own).",
  );
  expect(
    render({ language: { name: "English", source: "fallback" } }),
  ).toContain("The Course language is English (no Material is parsed yet");
});

test("due Reviews come first: 10 named, with their recall, and how many more", () => {
  const ids = Array.from({ length: 12 }, (_, i) => `r${i}`);
  const text = render({
    kcs: ids.map(kc),
    ranked: ids.map(review),
    recall: new Map(ids.map((id) => [id, taught(0.5, true)])),
  });
  expect(text).toContain("KC r0 (KC id r0; weak, recall 50%)");
  expect(text).toContain("KC r9 (KC id r9");
  expect(text).not.toContain("KC r10 (");
  expect(text).toContain("And 2 more.");
});

test("the final stretch names the first items of the ranking instead", () => {
  const text = render({
    exam: { examDate: "2026-11-10", goal: "good_grade" },
    ranked: [
      review("k3"),
      { kind: "topic", topicId: "t1", untaught: ["k1"], value: 1, effort: 15 },
    ],
  });
  expect(text).toContain("The final stretch");
  expect(text).toContain(
    "- Review: KC k3 (KC id k3)\n- Topic: Topic t1 (Topic id t1)",
  );
  expect(text).not.toContain("Next Topic");
});

test("nothing in the plan is said plainly, and every Topic stays listed", () => {
  const text = render({ ranked: [] });
  expect(text).toContain("## Proposal\nNothing in the plan to propose.");
  // A Student can redirect to any Topic, skipped ones too.
  expect(text).toContain("Topic t2 (Topic id t2): skipped, 0 of 1 learned");
});

test("a Student who redirected: today's checks touch another Topic, whose notes show", () => {
  const text = render({
    recall: new Map([["k3", taught(0.95)]]),
    attempts: [
      {
        kcId: "k1",
        sessionId: "s0",
        createdAt: "2026-11-05T10:00:00Z",
        result: "full",
        help: "none",
      },
      {
        kcId: "k2",
        sessionId: "s0",
        createdAt: "2026-11-05T10:05:00Z",
        result: "partial",
        help: "some",
      },
      {
        kcId: "k3",
        sessionId: "s1",
        createdAt: "2026-11-07T09:55:00Z",
        result: "full",
        help: "none",
      },
    ],
    session: {
      id: "s1",
      startedAt: "2026-11-07T09:48:00Z",
      plannedMinutes: null,
      questions: [
        {
          prompt: "Why k3?",
          kcIds: ["k3"],
          parts: [],
          answered: true,
          gradedAt: "2026-11-07T09:55:00Z",
        },
        {
          prompt: "And k1?",
          kcIds: ["k1"],
          parts: [
            { position: 1, prompt: "Name it.", hints: 2, solutionShown: false },
            { position: 2, prompt: "Prove it.", hints: 0, solutionShown: true },
          ],
          answered: false,
          gradedAt: null,
        },
      ],
      readings: [],
    },
  });
  expect(text).toContain("Shown without help today: KC k3 (KC id k3).");
  expect(text).toContain("Last graded Question 5 minutes ago.");
  expect(text).toContain(
    "Open Question, not answered, on KC k1 (KC id k1):\n> And k1?\nPart 1: Name it. (2 hints given)\nPart 2: Prove it. (solution shown)",
  );
  expect(text).toContain("## Topic notes: Topic t2\nNever shown.");
  expect(text).toContain(
    "## Last session\n2026-11-05: Topic t1; 2 KCs checked, 1 below full.",
  );
  expect(text).toContain("Topic t2 (Topic id t2): skipped, 1 of 1 learned");
});

describe("the session's length and Topic", () => {
  const session = (
    plannedMinutes: number | null,
    questions: TutorContextInput["session"]["questions"] = [],
  ) => ({
    id: "s1",
    startedAt: "2026-11-07T09:48:00Z",
    plannedMinutes,
    questions,
    readings: [],
  });

  test("says the time used and left, or that it is up", () => {
    expect(render({ session: session(30) })).toContain(
      "The Student chose 30 minutes: 12 used, 18 left.",
    );
    expect(render({ session: session(10) })).toContain(
      "The Student chose 10 minutes: 12 used, the time is up.",
    );
  });

  test("lists each KC once by its newest Attempt today, shown or worked on", () => {
    const attempt = (
      kcId: string,
      createdAt: string,
      result: "full" | "partial",
      help: "none" | "some",
    ) => ({ kcId, sessionId: "s1", createdAt, result, help });
    const context = build({
      attempts: [
        attempt("k1", "2026-11-07T09:50:00Z", "full", "none"),
        attempt("k1", "2026-11-07T09:55:00Z", "partial", "none"),
        attempt("k2", "2026-11-07T09:56:00Z", "full", "some"),
        attempt("k3", "2026-11-07T09:57:00Z", "full", "none"),
      ],
    });
    expect(context.session.checkedToday).toEqual([
      { id: "k1", name: "KC k1", state: "worked" },
      { id: "k2", name: "KC k2", state: "worked" },
      { id: "k3", name: "KC k3", state: "shown" },
    ]);
    const text = renderTutorContext(context);
    expect(text).toContain("Shown without help today: KC k3 (KC id k3).");
    expect(text).toContain(
      "Worked on today, not yet shown without help: KC k1 (KC id k1); KC k2 (KC id k2).",
    );
  });

  test("the Topic is the newest Question's, else the proposal's, with its KCs in order", () => {
    expect(build().session.topic).toEqual({
      id: "t1",
      name: "Topic t1",
      kcs: [
        { id: "k1", name: "KC k1" },
        { id: "k2", name: "KC k2" },
      ],
    });
    const asked = build({
      session: session(null, [
        {
          prompt: "?",
          kcIds: ["k3"],
          parts: [],
          answered: false,
          gradedAt: null,
        },
      ]),
    });
    expect(asked.session.topic?.id).toBe("t2");
    expect(build({ ranked: [] }).session.topic).toBeNull();
  });
});

describe("a mock session", () => {
  test("lists the mock's tasks as given, with their points, answers and reasons", () => {
    const text = render({
      mock: [
        {
          prompt: "Derive k1.",
          answer: "I don't know.",
          points: 6,
          awarded: 0,
          reasons: ["No derivation (0 points)"],
          problemId: "e1",
        },
      ],
    });
    expect(text).toContain(
      "## The Mock exam this session goes through, most points lost first\n1. 0 of 6 points (problem id e1)\n> Derive k1.\nAnswer:\n> I don't know.\n- No derivation (0 points)",
    );
  });
});

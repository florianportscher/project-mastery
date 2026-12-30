import { expect, test } from "vitest";
import { topicOrigin } from "@/features/tutoring/domain/topic-origin";
import type { Entry } from "@/features/tutoring/domain/outline";
import type { RecordedCall } from "@/lib/ai/recorded-call";

const entry = (id: string, page: number) =>
  ({ id, document: "D1", pageFrom: page, pageTo: page }) as Entry;
const outline = {
  documents: [{ id: "D1", materialId: "m1", name: "Script" }],
  entries: [entry("S1", 1), entry("S2", 2), entry("S3", 3)],
};
const draft = (title: string, sections: string[]) => ({
  title,
  question: `What is ${title}?`,
  sections,
});
const topic = (id: string, title: string, sections: string[]) => ({
  ...draft(title, sections),
  id,
  tasks: [],
});
const joined = (title: string, keys: string[]) => ({
  title,
  keys,
  weight: "high",
});

/** A part and a join as recorded, with the drafts as a1, a2, … */
function calls(
  drafts: Array<ReturnType<typeof draft>>,
  order: Array<ReturnType<typeof joined>>,
): RecordedCall[] {
  const lines = drafts.map(
    ({ title, question }, index) =>
      `a${index + 1} | ${title} | ${question} | Explains it | 1 sections`,
  );
  return [
    { id: "part", task: "map_part", sent: "x", answer: { topics: drafts } },
    { id: "join", task: "map_join", sent: lines.join("\n"), answer: { order } },
  ];
}

test("drafts that share a section but stay apart were not taken apart", () => {
  const topics = [
    topic("t1", "Mean", ["S1", "S2"]),
    topic("t2", "Spread", ["S2", "S3"]),
  ];
  const record = calls(
    [draft("Mean", ["S1", "S2"]), draft("Spread", ["S2", "S3"])],
    [joined("", ["a1"]), joined("", ["a2"])],
  );
  expect(topicOrigin(topics[0]!, topics, outline, record)).toMatchObject({
    drafts: [{ key: "a1" }],
    joins: [{ merged: [{ key: "a1" }], undone: false }],
  });
});

test("a merge that became two topics was taken apart", () => {
  const topics = [topic("t1", "Mean", ["S1"]), topic("t2", "Spread", ["S2"])];
  const record = calls(
    [draft("Mean", ["S1"]), draft("Spread", ["S2"])],
    [joined("Mean and spread", ["a1", "a2"])],
  );
  expect(topicOrigin(topics[1]!, topics, outline, record)).toMatchObject({
    drafts: [{ key: "a2" }],
    joins: [{ merged: [{ key: "a1" }, { key: "a2" }], undone: true }],
  });
});

test("a title with a bar in brackets is found in the join", () => {
  const topics = [topic("t1", "Conditional probability P(A | B)", ["S1"])];
  const record = calls(
    [draft("Conditional probability P(A | B)", ["S1"])],
    [joined("", ["a1"])],
  );
  expect(topicOrigin(topics[0]!, topics, outline, record)).toMatchObject({
    drafts: [{ key: "a1" }],
    joins: [{ weight: "high" }],
  });
});

test("a topic made from tasks alone still has its draft", () => {
  const topics = [topic("t1", "Search", []), topic("t2", "Planning", [])];
  const record = calls(
    [draft("Search", []), draft("Planning", [])],
    [joined("", ["a1"]), joined("", ["a2"])],
  );
  expect(topicOrigin(topics[1]!, topics, outline, record)).toMatchObject({
    drafts: [{ key: "a2", call: "part" }],
    joins: [{ call: "join", merged: [{ title: "Planning" }] }],
    madeBy: null,
  });
});

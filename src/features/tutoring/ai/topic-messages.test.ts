import { expect, test, vi } from "vitest";
import {
  courseMapSchema,
  type CourseMap,
} from "@/features/tutoring/domain/course-map";
import { relevantMap } from "@/features/tutoring/domain/relevance";

vi.mock("server-only", () => ({}));

const { topicText } = await import("./topic-messages");

const place = { document: "D1", from: 1, to: 1, pageFrom: 1, pageTo: 1 };
const part = (id: string, kind: CourseMap["parts"][number]["kind"]) => ({
  id,
  title: id,
  kind,
  place,
  aside: [],
  copies: [],
  repeats: null,
  calls: {},
});
const topic = (id: string, needs: string[]) => ({
  id,
  part: "P1",
  title: `Topic ${id}`,
  question: "",
  terms: [],
  places: [place],
  needs,
});
const question = (inPart: string, about: string, points: number) => ({
  id: `${inPart}-${about}`,
  part: inPart,
  label: "1",
  asks: "",
  points,
  place,
  topic: about,
  announced: null,
  solutions: [],
});

/** t4 builds on t1 only through t2, and alone is asked in the exam P3. */
const map = courseMapSchema.parse({
  documents: [],
  parts: [part("P1", "teaching"), part("P2", "exam"), part("P3", "exam")],
  topics: [
    topic("t1", []),
    topic("t2", ["t1"]),
    topic("t3", ["t1"]),
    topic("t4", ["t2"]),
  ],
  questions: [
    question("P2", "t2", 5),
    question("P2", "t1", 5),
    question("P3", "t4", 10),
  ],
  announced: [],
  calls: {},
});
const linesOf = (map: CourseMap, index: number) =>
  topicText(map, map.topics[index]!).split("\n").slice(3);

test("the calls about a foundation hear what builds on it and how often that is asked", () => {
  expect(linesOf(map, 0)).toEqual([
    "In the old exams: in 1 of 2, about 25% of what they ask",
    "Foundation for later topics, which can't be understood without it: Topic t2; Topic t3",
    "What builds on it, directly or through others, in the old exams: in 2 of 2",
  ]);
  expect(linesOf(map, 3)).toEqual([
    "In the old exams: in 1 of 2, about 50% of what they ask",
  ]);
});

test("an exam that isn't relevant doesn't count for a foundation either", () => {
  const without = (...notRelevant: string[]) =>
    relevantMap(map, { notRelevant, groupWeights: {}, wholeGroups: [] });
  expect(linesOf(without("P3"), 0)).toContain(
    "What builds on it, directly or through others, in the old exams: in 1 of 1",
  );
  // Without any, only what builds on it is known.
  expect(linesOf(without("P2", "P3"), 0)).toEqual([
    "Foundation for later topics, which can't be understood without it: Topic t2; Topic t3",
  ]);
});

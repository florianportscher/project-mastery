import { expect, test, vi } from "vitest";
import {
  courseMapSchema,
  type CourseMap,
} from "@/features/tutoring/domain/course-map";

vi.mock("server-only", () => ({}));

const { briefingCourse } = await import("./briefing");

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
const topic = (id: string, needs?: string[]) => ({
  id,
  part: "P1",
  title: `Topic ${id}`,
  question: "",
  terms: [],
  places: [place],
  ...(needs && { needs }),
});
const question = (id: string, points: number, about: string) => ({
  id,
  part: "P2",
  label: id,
  asks: "",
  points,
  place,
  topic: about,
  announced: null,
  solutions: [],
});

const courseOf = (topics: Array<ReturnType<typeof topic>>) =>
  briefingCourse({
    courseName: "C",
    organisation: "",
    map: courseMapSchema.parse({
      documents: [],
      parts: [part("P1", "teaching"), part("P2", "exam")],
      topics,
      questions: [question("1", 2, "t2"), question("2", 6, "t3")],
      announced: [],
      calls: {},
    }),
  });

test("a foundation is told with all that the exams ask about what builds on it", () => {
  const text = courseOf([
    topic("t1", []),
    topic("t2", ["t1"]),
    topic("t3", ["t2"]),
    topic("t4", ["t3"]),
  ]);
  const lines = text.split("\n").filter((line) => /^t\d /.test(line));
  expect(lines).toEqual([
    "t1 Topic t1 (foundation of: t2; what builds on it is asked in: P2 100% of its points)",
    "t2 Topic t2 (asked in: P2 25% of its points) (foundation of: t3; what builds on it is asked in: P2 75% of its points)",
    "t3 Topic t3 (asked in: P2 75% of its points) (foundation of: t4; what builds on it is asked in: nothing)",
    "t4 Topic t4",
  ]);
});

test("a map from before topics had foundations can still be planned", () => {
  expect(courseOf([topic("t1"), topic("t2")])).toMatch(/^t1 Topic t1$/m);
});

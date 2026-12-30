import { expect, test } from "vitest";
import {
  joinedTasks,
  listedTasks,
  partsOf,
  placesOf,
  portionsOf,
  questionsOf,
  skeleton,
  topicsOf,
  UnusableAnswer,
} from "./file-parts";
import type { Passage } from "./passages";

const passage = (number: number, over: Partial<Passage> = {}): Passage => ({
  id: `D1.${number}`,
  document: "D1",
  number,
  documentName: "Slides",
  pageFrom: number,
  pageTo: number,
  heading: null,
  label: "content",
  markdown: `Text ${number}`,
  ...over,
});
const many = (count: number) =>
  Array.from({ length: count }, (_, index) => passage(index + 1));
const at = (from: number, to = from) => ({
  document: "D1",
  from,
  to,
  pageFrom: from,
  pageTo: to,
});

test("a file is cut where a part starts, and nothing of it is lost", () => {
  const passages = [
    passage(1, { markdown: "Contents" }),
    passage(2, { markdown: "Lecture 1: Mean" }),
    passage(3),
    passage(4, { markdown: "Exam 2024", heading: "Exam 2024" }),
  ];
  const parts = partsOf(
    {
      parts: [
        { title: "Exam 2024", kind: "exam", from: 4 },
        { title: "Lecture 1: Mean", kind: "teaching", from: 2 },
        { title: "Made up", kind: "other", from: 9 },
        { title: "Twice", kind: "other", from: 4 },
      ],
    },
    passages,
  );
  expect(parts).toEqual([
    // What stands before the first part belongs to it.
    { title: "Lecture 1: Mean", kind: "teaching", place: at(1, 3) },
    { title: "Exam 2024", kind: "exam", place: at(4) },
  ]);
  expect(() => partsOf({ parts: [] }, passages)).toThrow("no part");
});

test("a title is only what is printed", () => {
  const passages = [
    passage(1, { markdown: "**Testing**" }),
    passage(2, { heading: "Regression" }),
  ];
  const titles = (title: string) =>
    partsOf(
      {
        parts: [
          { title, kind: "teaching", from: 1 },
          { title: "Lecture 8", kind: "teaching", from: 2 },
        ],
      },
      passages,
    ).map((part) => part.title);
  expect(titles("Lecture 7: Testing")).toEqual(["Testing", "Regression"]);
  expect(titles("Lecture 7")).toEqual(["Slides, p. 1", "Regression"]);
  // Of a file with one part, its name says more than a heading.
  expect(
    partsOf({ parts: [{ title: "Nowhere", kind: "exam", from: 1 }] }, passages),
  ).toMatchObject([{ title: "Slides" }]);
});

test("a long part is cut at a heading into portions of about the same size", () => {
  const passages = many(10).map((each, index) => ({
    ...each,
    heading: index < 6 ? "One" : "Two",
    markdown: "x".repeat(100),
  }));
  expect(portionsOf(passages, 1_000)).toEqual([passages]);
  expect(portionsOf(passages, 600).map((portion) => portion.length)).toEqual([
    6, 4,
  ]);
  // Without a heading it is cut all the same.
  const plain = passages.map((each) => ({ ...each, heading: null }));
  const portions = portionsOf(plain, 400);
  expect(portions.length).toBeGreaterThan(1);
  expect(portions.flat()).toEqual(plain);
});

const topic = (title: string, ranges: Array<[number, number]>) => ({
  title,
  question: "What?",
  terms: ["Text 1", "never printed"],
  passages: ranges.map(([from, to]) => ({ from, to })),
});

test("every passage stands in one topic or aside", () => {
  const passages = many(8);
  const { topics, aside, plan } = topicsOf(
    {
      place: " Lecture 2 ",
      plan: [{ from: 1, to: 1 }],
      topics: [
        topic("A", [
          [2, 3],
          [6, 6],
        ]),
        // 3 is taken, 90 isn't there.
        topic("B", [[3, 4]]),
        topic("Nothing", [[90, 99]]),
      ],
      aside: [{ passages: [{ from: 8, to: 8 }], why: "organisation" }],
    },
    passages,
  );
  expect(topics.map(({ title, places }) => [title, places])).toEqual([
    // 1 is before every topic, and 7 was forgotten after 6.
    ["A", [at(1, 3), at(6, 7)]],
    // 5 was forgotten after 4.
    ["B", [at(4, 5)]],
  ]);
  expect(aside).toEqual([{ place: at(8), why: "organisation" }]);
  expect(plan).toBe("Text 1");
  expect(topics[0]!.terms).toEqual(["Text 1"]);
});

test("an answer that names nothing, or a topic for every page, is no use", () => {
  const empty = { place: "", plan: [], topics: [], aside: [] };
  expect(() => topicsOf(empty, many(3))).toThrow("no passage");
  const each = many(20).map(({ number }) =>
    topic(`Page ${number}`, [[number, number]]),
  );
  expect(() => topicsOf({ ...empty, topics: each }, many(20))).toThrow(
    "too many",
  );
});

test("a task's points are spread over the questions without their own", () => {
  const question = (label: string, points: number | null) => ({
    label,
    points,
    asks: `Do ${label}`,
  });
  const passages = [
    passage(1, { label: "exercise" }),
    passage(2, { label: "solution" }),
    passage(3, { label: "exercise" }),
  ];
  const questions = questionsOf(
    [
      { label: "Problem 2", from: 3, to: 3, points: 5, questions: [] },
      {
        label: "Problem 1",
        from: 1,
        to: 1,
        points: 10,
        questions: [
          question("a)", 4),
          question("b)", null),
          question("c)", null),
        ],
      },
      { label: "Gone", from: 9, to: 9, points: 1, questions: [] },
    ],
    passages,
  );
  expect(
    questions.map(({ label, points, solutions }) => [label, points, solutions]),
  ).toEqual([
    // The solution right after the task is its own.
    ["Problem 1 a)", 4, [at(2)]],
    ["Problem 1 b)", 3, [at(2)]],
    ["Problem 1 c)", 3, [at(2)]],
    ["Problem 2", 5, []],
  ]);
});

test("places join passages that follow each other", () => {
  const [one, two, , four] = many(4);
  expect(placesOf([one!, two!, four!])).toEqual([at(1, 2), at(4)]);
});

test("the outline of a file shows the headings inside a passage", () => {
  const text = skeleton([
    passage(1, {
      markdown: `Intro ${"and so on ".repeat(12)}\n\n## Lecture 5\n\nMore\n**Bold line**`,
    }),
  ]);
  expect(text).toContain("[1] p. 1, content: Intro");
  expect(text).toContain("headings inside: Lecture 5 | Bold line");
});

test("an exam without tasks, or with one that stands nowhere, is asked about again", () => {
  const passages = [passage(1, { label: "exercise" })];
  const task = (from: number) => ({
    label: "Problem",
    from,
    to: from,
    points: null,
    questions: [],
  });
  const listed = (tasks: ReturnType<typeof task>[], hasTasks: boolean) =>
    listedTasks({ tasks }, passages, { hasTasks, mayMiss: false });

  expect(listed([task(1)], true)).toHaveLength(1);
  expect(() => listed([], true)).toThrow(UnusableAnswer);
  expect(() => listed([task(1), task(9)], true)).toThrow(UnusableAnswer);
  // The exercises of a lecture may turn out to be none.
  expect(listed([], false)).toEqual([]);
  // The last answer counts as it is.
  expect(
    listedTasks({ tasks: [task(9)] }, passages, {
      hasTasks: true,
      mayMiss: true,
    }),
  ).toEqual([]);
});

test("a task that was cut between two portions is one again", () => {
  const task = (label: string, at: number, points: number | null) => ({
    label,
    from: at,
    to: at,
    points,
    questions: [{ label: `${at})`, points: null, asks: "" }],
  });
  const joined = joinedTasks([
    [task("Problem 1", 1, 5), task("Problem 2", 2, 20)],
    [task("problem 2", 3, null), task("Problem 3", 4, 5)],
    // Another sheet of the same part that starts its numbers again.
    [task("Problem 1", 5, 5)],
  ]);
  expect(joined.map(({ from, to, points }) => [from, to, points])).toEqual([
    [1, 1, 5],
    [2, 3, 20],
    [4, 4, 5],
    [5, 5, 5],
  ]);
  expect(joined[1]!.questions.map(({ label }) => label)).toEqual(["2)", "3)"]);
});

test("no question is lost or doubled where a task was cut", () => {
  const task = (label: string, at: number, labels: string[]) => ({
    label,
    from: at,
    to: at,
    points: at === 1 ? 20 : null,
    questions: labels.map((each) => ({ label: each, points: null, asks: "" })),
  });
  const labels = (...halves: Array<ReturnType<typeof task>>) =>
    joinedTasks(halves.map((half) => [half])).map(({ questions }) =>
      questions.map(({ label }) => label),
    );
  // The first half was a question without a letter.
  expect(
    labels(task("Problem 3", 1, []), task("Problem 3", 2, ["b)", "c)"])),
  ).toEqual([["", "b)", "c)"]]);
  // The cut went through b).
  expect(
    labels(
      task("Problem 3", 1, ["a)", "b)"]),
      task("Problem 3", 2, ["b)", "c)"]),
    ),
  ).toEqual([["a)", "b)", "c)"]]);
  // Two tasks that only share a name without a number.
  expect(labels(task("Exercise", 1, []), task("Exercise", 2, []))).toEqual([
    [],
    [],
  ]);
});

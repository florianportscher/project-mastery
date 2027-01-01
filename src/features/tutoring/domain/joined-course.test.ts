import { expect, test } from "vitest";
import type { FilePart } from "./file-parts";
import {
  allQuestions,
  connected,
  inFixedOrder,
  joinedCourse,
  joinText,
  placedQuestions,
  questionsToPlace,
  topicsText,
} from "./joined-course";

const at = (document: string, from: number, to = from) => ({
  document,
  from,
  to,
  pageFrom: from,
  pageTo: to,
});
const part = (
  title: string,
  document: string,
  topics: string[],
  over: Partial<FilePart> = {},
): FilePart => ({
  title,
  kind: "teaching",
  place: at(document, 1, 10),
  printed: "",
  plan: "",
  aside: [],
  topics: topics.map((name, index) => ({
    title: name,
    question: `What is ${name}?`,
    terms: [name],
    places: [at(document, index + 1)],
  })),
  questions: [],
  calls: {},
  ...over,
});
const question = (label: string, document: string, from: number) => ({
  label,
  asks: "Do it",
  points: null,
  place: at(document, from),
  solutions: [],
});
const documents = ["D1", "D2", "D3"].map((id) => ({
  id,
  materialId: `m${id}`,
  name: `File ${id}`,
}));
const nothing = { order: [], same: [], announced: [], needs: [] };
const using = (topic: number) => ({ uses: "its formula", topic });
const first = { calls: [], now: "2027-01-01T00:00:00Z" };

test("the files have an order that the uploads don't change", () => {
  const file = (name: string, id = name) => ({ name, id });
  const files = [file("Lecture 10"), file("Lecture 2"), file("Exam")];
  const names = ["Exam", "Lecture 2", "Lecture 10"];
  expect(inFixedOrder(files).map(({ name }) => name)).toEqual(names);
  expect(inFixedOrder(files.toReversed()).map(({ name }) => name)).toEqual(
    names,
  );
});

test("one lecture is put in order only when it prints a plan", () => {
  const alone = part("One", "D1", ["a"]);
  const exam = part("Exam", "D2", [], { kind: "exam" });
  expect(joinText([alone, exam])).toBeNull();
  const planned = joinText([{ ...alone, plan: "1. One 2. Two" }, exam]);
  expect(planned).toContain("Printed plan:\n1. One 2. Two");
  expect(planned).not.toContain("Exam");
});

test("the lectures stand in the order of the answer, and none is lost", () => {
  const files = [
    part("Second", "D1", ["c"]),
    part("First", "D2", ["a", "b"]),
    part("After the first", "D2", ["d"]),
  ];
  const course = joinedCourse(
    documents,
    files,
    // The third is forgotten: it stays behind the one before it in its file.
    { ...nothing, order: [2, 1, 2, 9] },
    { ...first, calls: ["call"] },
  );
  expect(course.parts.map(({ title }) => title)).toEqual([
    "First",
    "After the first",
    "Second",
  ]);
  expect(course.topics.map(({ id, title }) => `${id} ${title}`)).toEqual([
    "t1 a",
    "t2 b",
    "t3 d",
    "t4 c",
  ]);
});

test("a topic taught twice is one, with the passages of both", () => {
  const files = [part("Later", "D1", ["a", "b"]), part("Earlier", "D2", ["c"])];
  const { topics } = joinedCourse(
    documents,
    files,
    {
      ...nothing,
      order: [2, 1],
      // Two of the same lecture are not joined, however they are named.
      same: [
        { topic: 1, again: 3 },
        { topic: 1, again: 2 },
        { topic: 7, again: 1 },
      ],
    },
    first,
  );
  expect(topics.map(({ title, places }) => [title, places])).toEqual([
    ["c", [at("D2", 1), at("D1", 1)]],
    ["b", [at("D1", 2)]],
  ]);
});

test("only a lecture that is printed and isn't there is announced", () => {
  const files = [
    part("Lecture 1: Mean", "D1", ["a"], {
      plan: "Mean, Testing, Regression",
    }),
    part("Lecture 2: Testing", "D2", ["b"]),
  ];
  const announced = ["Testing", "Regression", "Regression", "Clustering"].map(
    (title) => ({ title, after: 2 }),
  );
  const course = joinedCourse(
    documents,
    files,
    { ...nothing, announced },
    first,
  );
  expect(course.announced).toEqual([
    { id: "a1", title: "Regression", after: "P2" },
  ]);
  expect(topicsText(course)).toContain(
    "ANNOUNCED, NO MATERIAL YET\n3. Regression",
  );
});

test("a question gets its topic from where it stands, or from the answer", () => {
  const files = [
    part("Lecture", "D1", ["a", "b"], {
      questions: [
        question("Exercise 1", "D1", 2),
        question("Self-test", "D1", 9),
      ],
    }),
    part("Exam", "D2", [], {
      kind: "exam",
      questions: [
        question("Problem 1", "D2", 1),
        question("Problem 2", "D2", 2),
        question("Problem 3", "D2", 3),
      ],
    }),
  ];
  const course = joinedCourse(documents, files, nothing, first);
  expect(course.questions[0]).toMatchObject({ id: "q1", topic: "t2" });
  // Also of a lecture what stands in none of its topics.
  const [lecture, { part: exam } = { part: null }, ...others] =
    questionsToPlace(course);
  expect(lecture).toMatchObject({
    part: { title: "Lecture" },
    questions: ["q2"],
  });
  expect(exam).toMatchObject({ title: "Exam" });
  expect(others).toEqual([]);

  const placed = placedQuestions(
    {
      placed: [
        { question: 1, topic: 1 },
        { question: 2, topic: null },
        { question: 3, topic: 99 },
      ],
    },
    course,
    course.questions.filter(({ part }) => part === exam!.id),
  );
  // Only "none" is an answer: a wrong number or nothing has to be asked again.
  expect(placed.map(({ id }) => id)).toEqual(["q3", "q4"]);
  const map = connected(
    course,
    [{ part: exam!.id, calls: ["c1"], questions: placed }],
    [
      {
        part: exam!.id,
        calls: ["c2"],
        solutions: [{ question: "q3", places: [at("D3", 4)] }],
      },
    ],
  );
  expect(map.questions.map(({ id, topic }) => [id, topic])).toEqual([
    ["q1", "t2"],
    ["q2", null],
    ["q3", "t1"],
    ["q4", null],
    ["q5", null],
  ]);
  expect(map.questions[2]!.solutions).toEqual([at("D3", 4)]);
  expect(map.parts.find(({ id }) => id === exam!.id)!.calls).toEqual({
    place_questions: ["c1"],
    match_solutions: ["c2"],
  });
  // Numbered through, under the part they stand in.
  expect(allQuestions(course)).toBe(
    "Lecture\n1. Exercise 1: Do it\n2. Self-test: Do it\n\nExam\n3. Problem 1: Do it\n4. Problem 2: Do it\n5. Problem 3: Do it",
  );
});

test("a topic builds only on others that are taught before it", () => {
  const files = [part("Later", "D1", ["a", "b"]), part("Earlier", "D2", ["c"])];
  const { topics } = joinedCourse(
    documents,
    files,
    {
      ...nothing,
      order: [2, 1],
      // The first of "Later" is the one of "Earlier" again.
      same: [{ topic: 1, again: 3 }],
      needs: [
        { topic: 2, needs: [1, 2, 9].map(using) },
        // By its other number, on itself, and on one that comes later.
        { topic: 3, needs: [1, 2].map(using) },
        { topic: 7, needs: [using(1)] },
      ],
    },
    first,
  );
  expect(topics.map(({ id, title, needs }) => [id, title, needs])).toEqual([
    ["t1", "c", []],
    ["t2", "b", ["t1"]],
  ]);
});

test("a link that names nothing it uses is none", () => {
  const { topics } = joinedCourse(
    documents,
    [part("One", "D1", ["overview", "a", "b"])],
    {
      ...nothing,
      needs: [{ topic: 3, needs: [{ uses: " – ", topic: 1 }, using(2)] }],
    },
    first,
  );
  expect(topics.map(({ needs }) => needs)).toEqual([[], [], ["t2"]]);
});

test("the join sees what is learned in each topic", () => {
  const files = [part("One", "D1", ["a"]), part("Two", "D2", ["b"])];
  files[1]!.topics[0]!.terms = [];
  const sent = joinText(files);
  expect(sent).toContain("1. a: What is a? (a)");
  // A topic without terms has no empty parentheses.
  expect(sent).toMatch(/2\. b: What is b\?$/);
});

test("a foundation stays one when the topic between was deleted", () => {
  const known = (title: string, id: string, document: string) => {
    const whole = part(title, document, [title]);
    return { ...whole, topics: whole.topics.map((each) => ({ ...each, id })) };
  };
  const { topics } = joinedCourse(
    documents,
    [known("a", "t1", "D1"), known("c", "t3", "D2")],
    // Sent as 1, 2 and, of the deleted file, 3.
    {
      ...nothing,
      needs: [
        { topic: 2, needs: [using(3)] },
        { topic: 3, needs: [using(1)] },
      ],
    },
    { ...first, missing: [known("b", "t2", "D3")] },
  );
  expect(topics.map(({ id, needs }) => [id, needs])).toEqual([
    ["t1", []],
    ["t3", ["t1"]],
  ]);
});

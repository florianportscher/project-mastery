import { expect, test } from "vitest";
import {
  closedParts,
  dependents,
  examShare,
  isOpenPage,
  knowsShares,
  neededOf,
  oldExams,
  openDocuments,
  sectionsOf,
  taskMaterialIds,
  type CourseMap,
} from "./course-map";
import { isWithheld } from "./plan";

const at = (document: string, from: number, to = from) => ({
  document,
  from,
  to,
  pageFrom: from,
  pageTo: to,
});
const part = (
  id: string,
  kind: CourseMap["parts"][number]["kind"],
  place: ReturnType<typeof at>,
) => ({
  id,
  title: id,
  kind,
  place,
  aside: [],
  printed: "",
  plan: "",
  gone: false,
  copies: [],
  repeats: null,
  calls: {},
});
const question = (
  id: string,
  inPart: string,
  points: number | null,
  topic: string | null,
  solutions: ReturnType<typeof at>[] = [],
) => ({
  id,
  part: inPart,
  label: id,
  asks: "",
  points,
  place: at("D2", 1),
  topic,
  announced: null,
  solutions,
});

/** A lecture, two exams in one file, and two documents of solutions. */
const map: CourseMap = {
  documents: ["D1", "D2", "D3", "D4"].map((id) => ({
    id,
    materialId: `m${id}`,
    name: id,
  })),
  parts: [
    part("P1", "teaching", at("D1", 1, 9)),
    part("P2", "teaching", at("D1", 10, 19)),
    part("P3", "exam", at("D2", 1, 4)),
    part("P4", "exam", at("D2", 5, 9)),
    part("P5", "solutions", at("D3", 1, 9)),
    part("P6", "solutions", at("D4", 1, 9)),
  ],
  topics: [
    {
      id: "t1",
      part: "P1",
      title: "Mean",
      question: "",
      terms: [],
      places: [at("D1", 1)],
      needs: [],
    },
  ],
  questions: [
    question("q1", "P3", 30, "t1", [at("D3", 2)]),
    question("q2", "P3", 10, null),
    // This exam prints no points.
    question("q3", "P4", null, "t1", [at("D4", 2)]),
    question("q4", "P4", null, null),
  ],
  announced: [
    { id: "a1", title: "Last", after: null },
    { id: "a2", title: "After the second", after: "P2" },
    { id: "a3", title: "After the first", after: "P1" },
  ],
  calls: {},
};

test("each old exam counts the same, by points or by questions", () => {
  expect(oldExams(map).map(({ points }) => points)).toEqual([40, 0]);
  // 75% of the first and half of the second.
  expect(examShare(map, ({ topic }) => topic === "t1")).toBe(62.5);
  expect(examShare({ ...map, questions: [] }, () => true)).toBe(0);
});

test("announced lectures stand after the one they follow", () => {
  const names = sectionsOf(map).map((section) =>
    "part" in section ? section.part.id : section.announced.title,
  );
  // P2 has no topic of its own, so only what follows it is listed.
  expect(names).toEqual(["P1", "After the first", "After the second", "Last"]);
});

test("a kept exam closes its solutions with it, and nothing of the other", () => {
  expect(closedParts(map, ["P3"]).map(({ id }) => id)).toEqual(["P3", "P5"]);
  expect(openDocuments(map, ["P3"]).map(({ id }) => id)).toEqual([
    "D1",
    "D2",
    "D4",
  ]);
  // Only an exam that was kept after the task was made can be in it.
  const task = (material: string, created_at: string) => ({
    material_ids: [material],
    created_at,
    figures: [],
  });
  const plan = { keptParts: ["P3"], keptSince: "2026-12-30T10:00:00Z" };
  const [before, after] = ["2026-12-30T09:00:00Z", "2026-12-30T11:00:00Z"];
  expect(isWithheld(task("mD2", before), map, plan)).toBe(true);
  expect(isWithheld(task("mD3", before), map, plan)).toBe(true);
  expect(isWithheld(task("mD1", before), map, plan)).toBe(false);
  expect(isWithheld(task("mD2", after), map, plan)).toBe(false);
  // From a lecture's own exercise, on the page where the exam starts.
  const [{ place }] = closedParts(map, ["P3"]) as [CourseMap["parts"][number]];
  const pictured = (page: number) => ({
    ...task("none", before),
    figures: [{ materialId: `m${place.document}`, document: "", page }],
  });
  expect(isWithheld(pictured(place.pageFrom), map, plan)).toBe(true);
  expect(isWithheld(pictured(place.pageTo + 1), map, plan)).toBe(false);
  expect(closedParts(map, [])).toEqual([]);
});

test("a task remembers the exams and sheets it may come from", () => {
  const shown = [
    { document: "D1", number: 3 },
    { document: "D2", number: 1 },
  ];
  expect(taskMaterialIds(map, shown)).toEqual(["mD2"]);
});

test("an exam that is there twice counts once and is kept whole", () => {
  const twice: CourseMap = {
    ...map,
    parts: map.parts.map((each) => {
      if (each.id === "P3") return { ...each, copies: ["P4"] };
      return each.id === "P4"
        ? { ...each, copies: ["P3"], repeats: "P3" }
        : each;
    }),
  };
  expect(oldExams(twice).map(({ part }) => part.id)).toEqual(["P3"]);
  // With the solutions of both.
  expect(closedParts(twice, ["P3"]).map(({ id }) => id)).toEqual([
    "P3",
    "P4",
    "P5",
    "P6",
  ]);
});

test("an exam whose questions weren't found can be kept, and says nothing about the topics", () => {
  const unread = { ...map, questions: [] };
  expect(oldExams(unread).map(({ part }) => part.id)).toEqual(["P3", "P4"]);
  expect(knowsShares(unread)).toBe(false);
  expect(examShare(unread, () => true)).toBe(0);
  expect(knowsShares(map)).toBe(true);
});

test("the pages of a kept exam are closed in a document that is open", () => {
  const exams = openDocuments(map, ["P3"]).find(({ id }) => id === "D2")!;
  expect([1, 4, 5].map((page) => isOpenPage(exams, page))).toEqual([
    false,
    false,
    true,
  ]);
});

test("a topic knows all that builds on it, also through others", () => {
  const topics = [
    { id: "t1", needs: [] },
    { id: "t2", needs: ["t1"] },
    { id: "t3", needs: ["t2", "t1"] },
    { id: "t4", needs: [] },
  ];
  expect([...dependents(topics, "t1")]).toEqual(["t2", "t3"]);
  expect([...dependents(topics, "t3")]).toEqual([]);
});

test("a topic that is gone passes on what it built on", () => {
  const needs: Record<string, string[]> = { t3: ["t2"], t2: ["t1", "t3"] };
  const needsOf = (id: string) => needs[id] ?? [];
  expect(
    neededOf("t3", needsOf, { before: ["t1"], all: ["t1", "t3"] }),
  ).toEqual(["t1"]);
  // One that is there only comes later: it is left out with all behind it.
  expect(
    neededOf("t3", needsOf, { before: ["t1"], all: ["t1", "t3", "t2"] }),
  ).toEqual([]);
});

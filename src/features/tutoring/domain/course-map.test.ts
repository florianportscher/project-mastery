import { expect, test } from "vitest";
import {
  examShare,
  joinedMap,
  knownIds,
  mapText,
  parseMapText,
  partLetters,
  withPlaces,
  type DraftTopic,
} from "./course-map";

const draft = (key: string, over: Partial<DraftTopic> = {}): DraftTopic => ({
  key,
  title: `Topic ${key}`,
  question: "Why?",
  ability: "Can do it",
  buildsOn: "",
  confusedWith: "",
  sections: [],
  tasks: [],
  examPoints: 0,
  announced: "",
  ...over,
});
const line = (keys: string[], buildsOn: string[] = []) => ({
  keys,
  weight: "high" as const,
  buildsOn,
});
const titles = (map: { topics: { title: string }[] }) =>
  map.topics.map(({ title }) => title);

test("merged topics become one with the places of both", () => {
  const map = joinedMap(
    [
      draft("a1", { sections: ["S1"], tasks: ["T1"], examPoints: 4 }),
      draft("b1", { sections: ["S2"], tasks: ["T1", "T2"], examPoints: 6 }),
      draft("b2"),
    ],
    { course: "About", order: [line(["a1", "b1"]), line(["b2"], ["b1"])] },
  );
  expect(map.topics).toEqual([
    expect.objectContaining({
      id: "t1",
      title: "Topic a1",
      sections: ["S1", "S2"],
      tasks: ["T1", "T2"],
    }),
    // It built on the merged one, so now on the one that stayed.
    expect.objectContaining({ id: "t2", buildsOn: ["t1"] }),
  ]);
});

test("a topic the join forgot stays behind its neighbour", () => {
  const map = joinedMap([draft("a1"), draft("a2"), draft("a3")], {
    course: "",
    order: [line(["a3"]), line(["a1"]), line(["zz9"])],
  });
  expect(titles(map)).toEqual(["Topic a3", "Topic a1", "Topic a2"]);
});

test("nothing comes before what it builds on, and a circle breaks", () => {
  const map = joinedMap([draft("a1"), draft("a2"), draft("a3")], {
    course: "",
    order: [line(["a1"], ["a3"]), line(["a2"]), line(["a3"], ["a1"])],
  });
  expect(titles(map)).toEqual(["Topic a3", "Topic a1", "Topic a2"]);
  expect(map.topics.map(({ buildsOn }) => buildsOn)).toEqual([[], ["t1"], []]);
});

test("the text of the map reads back as it was", () => {
  const map = joinedMap(
    [
      draft("a1", {
        title: "Two\nlines: $x_1$",
        sections: ["S1"],
        tasks: ["T3"],
        examPoints: 2.5,
        confusedWith: "the other one",
      }),
      draft("a2"),
    ],
    {
      course: "A course.\n## t9 not a topic",
      order: [line(["a1"]), line(["a2"], ["a1"])],
    },
  );
  const read = parseMapText(mapText(map));
  expect(read.topics).toEqual([
    { ...map.topics[0], title: "Two lines: $x_1$" },
    map.topics[1],
  ]);
  expect(read.about).toContain("A course.");
});

test("entries without a place go under the topics named for them", () => {
  const map = joinedMap([draft("a1", { sections: ["S1"] })], {
    course: "",
    order: [line(["a1"])],
  });
  const entry = (id: string, type: "section" | "task") =>
    ({ id, type }) as Parameters<typeof withPlaces>[2][number];
  const placed = withPlaces(
    map,
    [
      { entry: "S2", topics: ["t1", "t7"] },
      { entry: "T1", topics: ["t1"] },
      { entry: "S9", topics: ["t1"] },
    ],
    [entry("S2", "section"), entry("T1", "task")],
  );
  expect(placed.topics[0]).toMatchObject({
    sections: ["S1", "S2"],
    tasks: ["T1"],
  });
});

test("ids the model made up are dropped, others go to their line", () => {
  const entries = [
    { id: "S1", type: "section" },
    { id: "T1", type: "task" },
  ] as Parameters<typeof knownIds>[1]["entries"];
  expect(
    knownIds(draft("a1", { sections: ["T1", "S8"], tasks: ["S1"] }), {
      entries,
    }),
  ).toMatchObject({ sections: ["S1"], tasks: ["T1"] });
});

test("a topic's share is of the points the old exams print", () => {
  const entry = (id: string, kind: string, points: number | null) => ({
    id,
    kind,
    points,
  });
  const entries = [
    entry("T1", "exam", 20),
    entry("T2", "exam", 20),
    entry("T3", "exam", 40),
    entry("T4", "exercise", 99),
  ] as Parameters<typeof examShare>[1]["entries"];
  expect(examShare({ tasks: ["T1", "T2", "T4"] }, { entries })).toBe(50);
  expect(examShare({ tasks: ["T3"] }, { entries })).toBe(50);
  expect(examShare({ tasks: ["T4"] }, { entries })).toBe(0);
  const unpriced = [{ ...entries[0]!, points: null }];
  expect(examShare({ tasks: ["T1"] }, { entries: unpriced })).toBe(0);
});

test("the parts' letters go on after z", () => {
  expect([0, 25, 26, 27, 52].map(partLetters)).toEqual([
    "a",
    "z",
    "aa",
    "ab",
    "ba",
  ]);
});

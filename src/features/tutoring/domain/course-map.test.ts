import { expect, test } from "vitest";
import {
  examShare,
  joinedMap,
  hasMaterial,
  knownSections,
  mapText,
  parseMapText,
  partLetters,
  withExamWeights,
  withGapsFilled,
  withTasks,
  type CourseMap,
  type DraftTopic,
} from "./course-map";
import type { Outline } from "./outline";

const draft = (key: string, over: Partial<DraftTopic> = {}): DraftTopic => ({
  key,
  title: `Topic ${key}`,
  question: "Why?",
  ability: "Can do it",
  buildsOn: "",
  confusedWith: "",
  sections: [],
  ...over,
});
const line = (keys: string[], buildsOn: string[] = [], ability = "") => ({
  keys,
  title: ability && `Title of ${ability}`,
  question: "",
  ability,
  confusedWith: "",
  weight: "high" as const,
  buildsOn,
});
/** A map of plain topics t1, t2, … */
const mapOf = (...topics: Array<Partial<CourseMap["topics"][number]>>) => ({
  about: "",
  topics: topics.map((topic, index) => ({
    id: `t${index + 1}`,
    title: `Topic ${index + 1}`,
    question: "",
    ability: "",
    buildsOn: [],
    confusedWith: "",
    sections: [],
    tasks: [],
    alsoIn: [],
    weight: "medium" as const,
    ...topic,
  })),
});
const exam = (
  id: string,
  points: number | null,
  parts: Array<number | null> = [],
  kind = "exam",
) =>
  ({
    id,
    type: "task",
    kind,
    about: "",
    points,
    parts: parts.map((each) => ({ label: "", points: each, asks: "" })),
  }) as unknown as Outline["entries"][number];
const outlineOf = (...entries: Outline["entries"]): Outline => ({
  documents: [],
  entries,
  facts: [],
});
const titles = (map: { topics: { title: string }[] }) =>
  map.topics.map(({ title }) => title);

test("merged topics become one with a new text and the places of both", () => {
  const map = joinedMap(
    [
      draft("a1", { sections: ["S1"] }),
      draft("b1", { sections: ["S2"] }),
      draft("b2"),
    ],
    {
      course: "About",
      order: [line(["a1", "b1"], [], "both"), line(["b2"], ["b1"], "changed")],
    },
  );
  expect(map.topics).toEqual([
    expect.objectContaining({
      id: "t1",
      title: "Title of both",
      ability: "both",
      sections: ["S1", "S2"],
    }),
    // It built on the merged one, so now on the one that stayed. Alone, it
    // keeps its text whatever the join wrote.
    expect.objectContaining({
      id: "t2",
      buildsOn: ["t1"],
      ability: "Can do it",
    }),
  ]);
});

test("without a new text a merged topic still names what all of them teach", () => {
  const map = joinedMap(
    [
      draft("a1", { ability: "Uses L2." }),
      draft("a2", { ability: "Uses L1.", confusedWith: "L1 and L2" }),
    ],
    { course: "", order: [line(["a1", "a2"])] },
  );
  expect(map.topics).toEqual([
    expect.objectContaining({
      title: "Topic a1",
      ability: "Uses L2. Uses L1.",
      confusedWith: "L1 and L2",
    }),
  ]);
});

test("a merge that is more than one sitting becomes topics that follow each other", () => {
  const sections = (from: number, count: number) =>
    Array.from({ length: count }, (_, index) => `S${from + index}`);
  const map = joinedMap(
    [
      draft("a1", { ability: "Starts.", sections: sections(1, 5) }),
      draft("b1", { ability: "Goes on.", sections: sections(6, 9) }),
      draft("b2", { sections: sections(15, 1) }),
      draft("b3"),
    ],
    {
      course: "",
      order: [line(["a1", "b1", "b2"], [], "all"), line(["b3"], ["b2"])],
    },
  );
  expect(map.topics).toEqual([
    // The text for all three would name what the first doesn't teach, so it
    // is called after its largest.
    expect.objectContaining({
      title: "Topic b1",
      ability: "Starts. Goes on.",
      sections: sections(1, 14),
    }),
    expect.objectContaining({
      title: "Topic b2",
      sections: ["S15"],
      buildsOn: ["t1"],
    }),
    expect.objectContaining({ title: "Topic b3", buildsOn: ["t2"] }),
  ]);
});

/** Basics, an introduction, the method, and a look back at both. */
const lookBack = () => [
  draft("a1", { title: "Basics" }),
  draft("a2", { title: "Intro", ability: "Begins." }),
  draft("b1", { title: "Method" }),
  draft("b2", { title: "Look back", buildsOn: "assumed: x; method; Intro" }),
];

test.each([
  [
    "behind the method",
    [line(["b1"], ["a2"]), line(["b2", "a2"], ["a1", "b1"], "all")],
  ],
  [
    "before the method",
    [line(["a2", "b2"], ["a1"], "all"), line(["b1"], ["a2"])],
  ],
  [
    "and is named by its later half",
    [line(["b1"], ["b2"]), line(["a2", "b2"], ["a1", "b1"], "all")],
  ],
])(
  "a merge of an introduction and a look back is undone when it stands %s",
  (_, order) => {
    const map = joinedMap(lookBack(), {
      course: "",
      order: [line(["a1"]), ...order],
    });
    expect(titles(map)).toEqual(["Basics", "Intro", "Method", "Look back"]);
    expect(map.topics[0]!.buildsOn).toEqual([]);
    expect(map.topics[1]!.buildsOn).toEqual(["t1"]);
    expect(map.topics[2]!.buildsOn).toEqual(["t2"]);
    expect(map.topics[3]!.buildsOn).toEqual(
      expect.arrayContaining(["t2", "t3"]),
    );
    expect(map.topics[1]!.ability).toBe("Begins.");
  },
);

test("a lecture that repeats another merges into it", () => {
  const map = joinedMap(
    [
      draft("a1", { title: "Mean" }),
      draft("a2", { title: "Variance", buildsOn: "Mean" }),
      draft("b1", { title: "Mean again" }),
      draft("b2", { title: "Variance again", buildsOn: "Mean again" }),
    ],
    {
      course: "",
      order: [line(["a1", "b1"]), line(["a2", "b2"], ["a1"], "all")],
    },
  );
  expect(titles(map)).toEqual(["Mean", "Title of all"]);
});

test("of two topics with one title the earlier is meant by those before the second", () => {
  const map = joinedMap(
    [
      draft("a1", { title: "Vectors" }),
      draft("a2", { title: "Norms" }),
      draft("a3", { title: "Norms in use", buildsOn: "Vectors" }),
      draft("c1", { title: "Vectors" }),
    ],
    {
      course: "",
      order: [line(["a1"]), line(["a2", "a3"], ["a1"], "all"), line(["c1"])],
    },
  );
  expect(titles(map)).toEqual(["Vectors", "Title of all", "Vectors"]);
});

test("a merge that names itself or shares its sections keeps its order", () => {
  const ten = (letter: string) =>
    Array.from({ length: 10 }, (_, index) => `S${letter}${index}`);
  const merged = (second: string[]) =>
    titles(
      joinedMap(
        [
          draft("a1", { sections: ten("1") }),
          draft("b1", { sections: second }),
        ],
        { course: "", order: [line(["a1", "b1"], ["b1"], "all")] },
      ),
    );
  expect(merged(ten("2"))).toEqual(["Topic a1", "Topic b1"]);
  expect(merged(ten("1"))).toEqual(["Title of all"]);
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
  const map = {
    ...mapOf(
      {
        title: "Two\nlines: $x_1$",
        question: "Why?",
        ability: "Can do it",
        sections: ["S1"],
        tasks: ["T3.1", "T4"],
        alsoIn: ["T5.2"],
        confusedWith: "the other one",
      },
      { question: "How?", ability: "Can", buildsOn: ["t1"] },
    ),
    about: "A course.\n## t9 not a topic",
  };
  const read = parseMapText(mapText(map));
  expect(read.topics).toEqual([
    { ...map.topics[0], title: "Two lines: $x_1$" },
    map.topics[1],
  ]);
  expect(read.about).toContain("A course.");
});

test("each question counts for one topic, and others may need it too", () => {
  const map = withTasks(mapOf({}, { sections: ["S1"] }), [
    { id: "T1.1", main: "t1", also: ["t2", "t1"] },
    { id: "T1.2", main: "t2", also: [] },
    { id: "T1.2", main: "t1", also: [] },
    { id: "S9", main: "t2", also: ["t1"] },
    { id: "T1.3", main: "none", also: ["t1"] },
    { id: "T1.4", main: "t7", also: [] },
  ]);
  expect(map.topics).toEqual([
    expect.objectContaining({ tasks: ["T1.1"], alsoIn: [], sections: [] }),
    expect.objectContaining({
      tasks: ["T1.2"],
      alsoIn: ["T1.1"],
      sections: ["S1", "S9"],
    }),
  ]);
});

test("what had no place gets one, and questions nobody teaches a topic at the end", () => {
  const added = {
    title: "Search",
    question: "",
    ability: "Finds a way",
    confusedWith: "",
  };
  const map = withGapsFilled(
    mapOf({ sections: ["S1"] }, {}),
    {
      places: [
        { entry: "S2", topics: ["t1", "t2", "t7"] },
        { entry: "T1", topics: ["t99", "t2", "t1"] },
        { entry: "T2.1", topics: ["t1"] },
        { entry: "S9", topics: ["t1"] },
      ],
      abilities: [
        { topic: "t1", ability: "Also S2" },
        { topic: "t3", ability: "Not there" },
      ],
      topics: [
        { ...added, buildsOn: ["t2", "t8"], entries: ["T2.1", "S3", "T9"] },
        { ...added, title: "Nobody asks", buildsOn: [], entries: ["T2.1"] },
      ],
    },
    ["S2", "S3", "T1", "T2.1"],
  );
  expect(map.topics).toEqual([
    expect.objectContaining({
      sections: ["S1", "S2"],
      alsoIn: ["T1"],
      ability: "Also S2",
    }),
    expect.objectContaining({ sections: ["S2"], tasks: ["T1"] }),
    expect.objectContaining({
      id: "t3",
      title: "Search",
      buildsOn: ["t2"],
      tasks: ["T2.1"],
      sections: ["S3"],
      ability: "Finds a way",
    }),
  ]);
});

test("a new topic takes questions next to the ones it is made for", () => {
  const text = { title: "", question: "", ability: "", confusedWith: "" };
  const map = withGapsFilled(
    mapOf({ tasks: ["T1.1", "T1.2", "T2"] }),
    {
      places: [{ entry: "T1.1", topics: [] }],
      abilities: [],
      topics: [
        { ...text, buildsOn: [], entries: ["T1.1", "T1.3", "T2"] },
        // The rest of a chapter that was cut in two.
        { ...text, buildsOn: [], entries: ["T1.2"] },
      ],
    },
    ["T1.3"],
    ["T1.1", "T1.2"],
  );
  expect(map.topics.map(({ tasks }) => tasks)).toEqual([
    ["T2"],
    ["T1.1", "T1.3"],
    ["T1.2"],
  ]);
});

test("ids the model made up are dropped", () => {
  const entries = [
    { id: "S1", type: "section" },
    exam("T1", 1),
  ] as Outline["entries"];
  expect(
    knownSections(draft("a1", { sections: ["T1", "S8", "S1", "S1"] }), {
      entries,
    }).sections,
  ).toEqual(["S1"]);
});

test("a topic's share is of the points of the questions that test it", () => {
  const entries = [
    exam("T1", 20, [15, 5]),
    // Only the task prints points: they are spread over its questions.
    exam("T2", 20, [null, null]),
    exam("T3", 40),
    exam("T4", 99, [], "exercise"),
  ];
  const share = (...tasks: string[]) => examShare({ tasks }, { entries });
  expect(share("T1.2")).toBe(6);
  expect(share("T1.1", "T2.1", "T4")).toBe(31);
  expect(share("T3")).toBe(50);
  expect(share("T4")).toBe(0);
  expect(examShare({ tasks: ["T1"] }, { entries: [exam("T1", null)] })).toBe(0);
});

test("weights follow the points of old exams, and stay without them", () => {
  const map = mapOf(
    { tasks: ["T1.1"], weight: "low" },
    { tasks: ["T1.2"], weight: "low" },
    { alsoIn: ["T1.1"], weight: "low" },
    { weight: "high" },
    { weight: "low" },
  );
  const weights = (outline: Outline) =>
    withExamWeights(map, outline).topics.map(({ weight }) => weight);
  expect(weights(outlineOf(exam("T1", 10, [9, 1])))).toEqual([
    "high",
    "medium",
    "medium",
    "medium",
    "low",
  ]);
  expect(weights(outlineOf(exam("T1", null, [null, null])))).toEqual([
    "low",
    "low",
    "low",
    "high",
    "low",
  ]);
});

test("a topic has material when a lecture section explains it", () => {
  const entries = [
    { id: "S1", type: "section", kind: "lecture" },
    { id: "S2", type: "section", kind: "solution" },
  ] as Outline["entries"];
  expect(hasMaterial({ sections: ["S2", "S1"] }, { entries })).toBe(true);
  expect(hasMaterial({ sections: ["S2"] }, { entries })).toBe(false);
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

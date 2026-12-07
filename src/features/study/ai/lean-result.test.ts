import { expect, test } from "vitest";
import { leanResult, leanTopic } from "@/features/study/ai/lean-result";

test("drops null, empty lists and empty texts at any depth, keeps 0 and false", () => {
  expect(
    leanResult({
      a: null,
      d: 0,
      e: false,
      f: { g: null, h: [{ i: "", j: 1 }, null], k: { l: [] }, m: {} },
    }).value,
  ).toEqual({ d: 0, e: false, f: { h: [{ j: 1 }], m: {} } });
});

test("keeps an empty list or text among the result's own fields", () => {
  expect(leanResult({ problems: [], note: "" }).value).toEqual({
    problems: [],
    note: "",
  });
});

test("getTopic reads recall as a percentage and carries no chunk id", () => {
  const { value } = leanTopic({
    id: "t-1",
    name: null,
    kcs: [
      {
        id: "k-1",
        recallToday: 0.848,
        buildsOn: [],
        sources: [{ chunkId: "c-1", link: "/m/1?pages=3", markdown: "x" }],
      },
      { id: "k-2", recallToday: null, sources: [] },
    ],
  });
  expect(value).toEqual({
    id: "t-1",
    kcs: [
      {
        id: "k-1",
        recall: "85%",
        sources: [{ link: "/m/1?pages=3", markdown: "x" }],
      },
      { id: "k-2" },
    ],
  });
});

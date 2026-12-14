import { describe, expect, test } from "vitest";
import {
  EMPTY_GRAPH,
  graphToSave,
  graphView,
  keepKnown,
  newSinceComparison,
  withComparison,
  type Graph,
  type GraphEdit,
} from "./graph";

const box = (kcId: string, groupId: string | null = null) => ({
  kcId,
  x: 0,
  y: 0,
  groupId,
});
const group = { id: "g1", name: "Tests", x: 0, y: 0, width: 300, height: 200 };
const arrow = (id: string, from: string, to: string, text = "needs") => ({
  id,
  from,
  to,
  text,
});

const map = new Set(["a", "b", "c"]);
const edit: GraphEdit = {
  boxes: [box("a", "g1"), box("b", "g1"), box("c")],
  groups: [group],
  arrows: [arrow("x", "a", "c"), arrow("y", "b", "c")],
};
const saved = graphToSave(EMPTY_GRAPH, edit, map);

/** The saved graph after a comparison of everything new in it. */
const compared = (graph: Graph = saved) =>
  withComparison(
    graph,
    newSinceComparison(graphView(graph, map, [])),
    { wrong: [{ arrowId: "x", reason: "The other way round." }], missing: [] },
    "2026-12-14T10:00:00Z",
  );

describe("graphView", () => {
  test("KCs of written chapters without a box are loose", () => {
    expect(
      graphView(saved, new Set([...map, "d"]), ["a", "d", "d"]).loose,
    ).toEqual(["d"]);
  });

  test("a KC that leaves the map disappears with its arrows and returns with them", () => {
    const left = graphView(saved, new Set(["a", "b"]), ["c"]);
    expect(left.boxes.map((b) => b.kcId)).toEqual(["a", "b"]);
    expect(left.arrows).toEqual([]);
    expect(left.loose).toEqual([]);

    // A save while it is gone keeps it; the map revives it.
    const kept = graphToSave(
      saved,
      { ...edit, boxes: edit.boxes.slice(0, 2), arrows: [] },
      new Set(["a", "b"]),
    );
    const back = graphView(kept, map, []);
    expect(back.boxes.map((b) => b.kcId)).toEqual(["a", "b", "c"]);
    expect(back.arrows.map((a) => a.id)).toEqual(["x", "y"]);
  });
});

describe("graphToSave", () => {
  test("drops boxes outside the map, unknown groups and arrows that name no box", () => {
    const graph = graphToSave(
      EMPTY_GRAPH,
      {
        boxes: [box("a", "gone"), box("z"), box("a")],
        groups: [],
        arrows: [arrow("x", "a", "z"), arrow("y", "a", "a")],
      },
      map,
    );
    expect(graph.boxes).toEqual([box("a")]);
    expect(graph.arrows).toEqual([]);
  });
});

describe("newSinceComparison", () => {
  test("everything is new before the first comparison", () => {
    const part = newSinceComparison(graphView(saved, map, []));
    expect(part.arrows.map((a) => a.id)).toEqual(["x", "y"]);
    expect(part.groups).toEqual([
      { id: "g1", name: "Tests", kcIds: ["a", "b"] },
    ]);
    expect(part.kcIds.toSorted()).toEqual(["a", "b", "c"]);
  });

  test("only what changed after a comparison is new, and the mark stays on what didn't", () => {
    const after = compared();
    expect(newSinceComparison(graphView(after, map, [])).kcIds).toEqual([]);

    const moved = graphToSave(
      after,
      {
        boxes: [box("a", "g1"), box("b"), box("c")],
        groups: [group],
        arrows: [arrow("x", "a", "c"), arrow("y", "b", "c", "is used by")],
      },
      map,
    );
    const view = graphView(moved, map, []);
    const part = newSinceComparison(view);
    expect(part.arrows.map((a) => a.id)).toEqual(["y"]);
    expect(part.groups).toEqual([{ id: "g1", name: "Tests", kcIds: ["a"] }]);
    expect(view.wrong).toEqual([
      { arrowId: "x", reason: "The other way round." },
    ]);
  });

  test("an arrow changed while the call ran stays new", () => {
    const part = newSinceComparison(graphView(saved, map, []));
    const changed = graphToSave(
      saved,
      { ...edit, arrows: [arrow("x", "a", "c", "other"), edit.arrows[1]!] },
      map,
    );
    const after = withComparison(
      changed,
      part,
      { wrong: [{ arrowId: "x", reason: "No." }], missing: [] },
      "now",
    );
    expect(after.arrows.map((a) => a.compared)).toEqual([false, true]);
    expect(after.comparison?.wrong).toEqual([]);
  });
});

describe("keepKnown", () => {
  test("drops what names an unknown arrow or box, a drawn connection, and more than two", () => {
    const view = graphView(saved, map, []);
    const part = newSinceComparison(view);
    const kept = keepKnown(
      {
        wrong: [
          { arrowId: "x", reason: "R" },
          { arrowId: "nope", reason: "R" },
        ],
        missing: [
          { from: "a", to: "zz", text: "M" },
          { from: "c", to: "a", text: "drawn" },
          { from: "a", to: "a", text: "self" },
          { from: "a", to: "b", text: "1" },
          { from: "b", to: "a", text: "same pair" },
        ],
      },
      part,
      new Set(["a", "b", "c"]),
      view.arrows,
    );
    expect(kept).toEqual({
      wrong: [{ arrowId: "x", reason: "R" }],
      missing: [{ from: "a", to: "b", text: "1" }],
    });
  });
});

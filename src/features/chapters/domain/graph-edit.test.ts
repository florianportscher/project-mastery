import { describe, expect, test } from "vitest";
import type { GraphEdit } from "@/features/chapters/domain/graph";
import {
  addGroup,
  connect,
  moveToGroup,
  placeBox,
  removeBox,
  removeGroup,
  settleBox,
} from "./graph-edit";

const empty: GraphEdit = { boxes: [], groups: [], arrows: [] };

describe("the graph editor's steps", () => {
  test("a loose box is added to a group without dragging", () => {
    const edit = placeBox(addGroup(empty, "g1", "Basics"), "a", {
      groupId: "g1",
    });
    expect(edit.boxes).toEqual([
      expect.objectContaining({ kcId: "a", groupId: "g1" }),
    ]);
    const group = edit.groups[0]!;
    expect(edit.boxes[0]!.x + 180).toBeLessThanOrEqual(group.width);
  });

  test("a box dropped inside a group joins it, with a relative position", () => {
    const withGroup = addGroup(empty, "g1", "Basics");
    const group = withGroup.groups[0]!;
    const edit = placeBox(withGroup, "a", {
      at: { x: group.x + 50, y: group.y + 80 },
    });
    expect(edit.boxes[0]).toMatchObject({ groupId: "g1", x: 50, y: 80 });
    // Dragged out again, it is in no group and keeps its place.
    const out = settleBox(
      { ...edit, boxes: [{ ...edit.boxes[0]!, x: 900, y: 900 }] },
      "a",
    );
    expect(out.boxes[0]).toMatchObject({
      groupId: null,
      x: group.x + 900,
      y: group.y + 900,
    });
  });

  test("deleting a group frees its boxes; deleting a box takes its arrows", () => {
    let edit = addGroup(empty, "g1", "");
    edit = placeBox(edit, "a", { groupId: "g1" });
    edit = placeBox(edit, "b", { at: { x: 2000, y: 2000 } });
    edit = connect(edit, "r1", "a", "b");
    const freed = removeGroup(edit, "g1");
    expect(freed.groups).toEqual([]);
    expect(freed.boxes.find((b) => b.kcId === "a")?.groupId).toBeNull();
    expect(removeBox(freed, "b").arrows).toEqual([]);
  });

  test("an arrow joins two boxes once, and a box not to itself", () => {
    let edit = placeBox(empty, "a");
    edit = placeBox(edit, "b");
    edit = connect(edit, "r1", "a", "b");
    expect(connect(edit, "r2", "a", "b")).toBe(edit);
    expect(connect(edit, "r3", "a", "a")).toBe(edit);
    expect(connect(edit, "r4", "a", "unknown")).toBe(edit);
    expect(moveToGroup(edit, "a", null)).toBe(edit);
  });
});

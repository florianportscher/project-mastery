import type { GraphEdit } from "@/features/chapters/domain/graph";

/**
 * What the Student does in the graph editor (#629), as pure steps on the
 * graph they see: each returns the new graph and leaves the old one alone.
 * A box in a group has its position relative to the group.
 */

export const BOX_WIDTH = 180;
export const BOX_HEIGHT = 56;
const GROUP_WIDTH = 380;
const GROUP_HEIGHT = 260;
export const MIN_GROUP_WIDTH = BOX_WIDTH + 32;
export const MIN_GROUP_HEIGHT = BOX_HEIGHT + 64;

const GAP = 24;
/** The room left between boxes, enough for an arrow and its text. */
const SPACING = 100;
/** Where a box lies in a group: below the group's name. */
const GROUP_TOP = 48;

type Box = GraphEdit["boxes"][number];
type Group = GraphEdit["groups"][number];
type Rect = { x: number; y: number; width: number; height: number };

const overlaps = (a: Rect, b: Rect) =>
  a.x < b.x + b.width &&
  b.x < a.x + a.width &&
  a.y < b.y + b.height &&
  b.y < a.y + a.height;

const boxRect = (box: Box): Rect => ({
  x: box.x,
  y: box.y,
  width: BOX_WIDTH,
  height: BOX_HEIGHT,
});

const groupRect = (group: Group): Rect => ({
  x: group.x,
  y: group.y,
  width: group.width,
  height: group.height,
});

/** The first slot of a grid, left to right, that no box or group covers. */
function freeSlot(edit: GraphEdit, width: number, height: number) {
  const taken = [
    ...edit.boxes.filter((box) => box.groupId === null).map(boxRect),
    ...edit.groups.map(groupRect),
  ];
  for (let index = 0; ; index += 1) {
    const slot = {
      x: GAP + (index % 4) * (width + SPACING),
      y: GAP + Math.floor(index / 4) * (height + SPACING),
      width,
      height,
    };
    if (!taken.some((rect) => overlaps(rect, slot))) return slot;
  }
}

/** Where the box with this KC lies on the canvas, whatever group it is in. */
function absolute(edit: GraphEdit, box: Box) {
  const group = edit.groups.find((g) => g.id === box.groupId);
  return group
    ? { x: group.x + box.x, y: group.y + box.y }
    : { x: box.x, y: box.y };
}

function put(edit: GraphEdit, box: Box): GraphEdit {
  return {
    ...edit,
    boxes: [...edit.boxes.filter((b) => b.kcId !== box.kcId), box],
  };
}

/** A box's slot in a group, after the boxes already in it. The group grows to hold it. */
function intoGroup(edit: GraphEdit, kcId: string, groupId: string): GraphEdit {
  const group = edit.groups.find((g) => g.id === groupId);
  if (!group) return edit;
  const inside = edit.boxes.filter(
    (box) => box.groupId === groupId && box.kcId !== kcId,
  ).length;
  const columns = Math.max(
    1,
    Math.floor((group.width - 16) / (BOX_WIDTH + 16)),
  );
  const x = 16 + (inside % columns) * (BOX_WIDTH + 16);
  const y = GROUP_TOP + Math.floor(inside / columns) * (BOX_HEIGHT + 16);
  const grown = {
    ...group,
    width: Math.max(group.width, x + BOX_WIDTH + 16),
    height: Math.max(group.height, y + BOX_HEIGHT + 16),
  };
  return put(
    { ...edit, groups: edit.groups.map((g) => (g.id === groupId ? grown : g)) },
    { kcId, x, y, groupId },
  );
}

/**
 * Puts a loose box on the canvas: at `at` if the Student dropped it there,
 * in the group `groupId` if given, or in the first free place.
 */
export function placeBox(
  edit: GraphEdit,
  kcId: string,
  where: { at?: { x: number; y: number }; groupId?: string } = {},
): GraphEdit {
  if (where.groupId) return intoGroup(edit, kcId, where.groupId);
  const at = where.at ?? freeSlot(edit, BOX_WIDTH, BOX_HEIGHT);
  return settleBox(put(edit, { kcId, x: at.x, y: at.y, groupId: null }), kcId);
}

/**
 * After a box was moved: it belongs to the group its middle lies in, if
 * any, and its position is made relative to that group.
 */
export function settleBox(edit: GraphEdit, kcId: string): GraphEdit {
  const box = edit.boxes.find((b) => b.kcId === kcId);
  if (!box) return edit;
  const at = absolute(edit, box);
  const middle = { x: at.x + BOX_WIDTH / 2, y: at.y + BOX_HEIGHT / 2 };
  const group = edit.groups.findLast(
    (g) =>
      middle.x >= g.x &&
      middle.x <= g.x + g.width &&
      middle.y >= g.y &&
      middle.y <= g.y + g.height,
  );
  return put(
    edit,
    group
      ? { kcId, x: at.x - group.x, y: at.y - group.y, groupId: group.id }
      : { kcId, x: at.x, y: at.y, groupId: null },
  );
}

/** Moves a box into a group, or out of every group, without dragging. */
export function moveToGroup(
  edit: GraphEdit,
  kcId: string,
  groupId: string | null,
): GraphEdit {
  const box = edit.boxes.find((b) => b.kcId === kcId);
  if (!box || box.groupId === groupId) return edit;
  if (groupId !== null) return intoGroup(edit, kcId, groupId);
  const at = absolute(edit, box);
  return put(edit, { kcId, x: at.x, y: at.y, groupId: null });
}

export function moveBox(
  edit: GraphEdit,
  kcId: string,
  at: { x: number; y: number },
): GraphEdit {
  return {
    ...edit,
    boxes: edit.boxes.map((box) =>
      box.kcId === kcId ? { ...box, ...at } : box,
    ),
  };
}

/** A new, empty group in the first free place. */
export function addGroup(edit: GraphEdit, id: string, name: string): GraphEdit {
  const slot = freeSlot(edit, GROUP_WIDTH, GROUP_HEIGHT);
  return { ...edit, groups: [...edit.groups, { id, name, ...slot }] };
}

/** Moves or resizes a group; a size is never smaller than a box with its name. */
export function changeGroup(
  edit: GraphEdit,
  id: string,
  change: Partial<Omit<Group, "id">>,
): GraphEdit {
  return {
    ...edit,
    groups: edit.groups.map((group) =>
      group.id === id
        ? {
            ...group,
            ...change,
            width: Math.max(MIN_GROUP_WIDTH, change.width ?? group.width),
            height: Math.max(MIN_GROUP_HEIGHT, change.height ?? group.height),
          }
        : group,
    ),
  };
}

/** Deletes a group: its boxes stay on the canvas, in no group. */
export function removeGroup(edit: GraphEdit, id: string): GraphEdit {
  const freed = edit.boxes
    .filter((box) => box.groupId === id)
    .reduce((current, box) => moveToGroup(current, box.kcId, null), edit);
  return { ...freed, groups: freed.groups.filter((g) => g.id !== id) };
}

/** Takes a box off the canvas, with its arrows: it is a loose box again. */
export function removeBox(edit: GraphEdit, kcId: string): GraphEdit {
  return {
    ...edit,
    boxes: edit.boxes.filter((box) => box.kcId !== kcId),
    arrows: edit.arrows.filter(
      (arrow) => arrow.from !== kcId && arrow.to !== kcId,
    ),
  };
}

/** A new arrow, with no text yet; none between a box and itself or twice the same way. */
export function connect(
  edit: GraphEdit,
  id: string,
  from: string,
  to: string,
): GraphEdit {
  const known = (kcId: string) => edit.boxes.some((box) => box.kcId === kcId);
  const twice = edit.arrows.some(
    (arrow) => arrow.from === from && arrow.to === to,
  );
  if (from === to || twice || !known(from) || !known(to)) return edit;
  return { ...edit, arrows: [...edit.arrows, { id, from, to, text: "" }] };
}

export function setArrowText(
  edit: GraphEdit,
  id: string,
  text: string,
): GraphEdit {
  return {
    ...edit,
    arrows: edit.arrows.map((arrow) =>
      arrow.id === id ? { ...arrow, text } : arrow,
    ),
  };
}

export function removeArrow(edit: GraphEdit, id: string): GraphEdit {
  return { ...edit, arrows: edit.arrows.filter((arrow) => arrow.id !== id) };
}

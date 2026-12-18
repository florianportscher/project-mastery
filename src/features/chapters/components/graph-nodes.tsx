import {
  Handle,
  MarkerType,
  NodeResizer,
  Position,
  type Edge,
  type Node,
  type NodeProps,
  type NodeTypes,
} from "@xyflow/react";
import type { Selection } from "@/features/chapters/components/graph-panels";
import type { GraphEdit } from "@/features/chapters/domain/graph";
import {
  BOX_HEIGHT,
  BOX_WIDTH,
  MIN_GROUP_HEIGHT,
  MIN_GROUP_WIDTH,
} from "@/features/chapters/domain/graph-edit";

type BoxData = { name: string; editable: boolean };
type GroupData = { name: string; editable: boolean };
export type BoxNode = Node<BoxData, "box">;
export type GroupNode = Node<GroupData, "group">;

const SIDES = [
  ["l", Position.Left],
  ["r", Position.Right],
  ["t", Position.Top],
  ["b", Position.Bottom],
] as const;

function BoxNodeView({ data }: NodeProps<BoxNode>) {
  return (
    <div className="flex size-full items-center rounded-md border bg-card px-2 text-sm shadow-xs">
      {SIDES.map(([id, position]) => (
        <Handle
          key={id}
          id={id}
          type="source"
          position={position}
          isConnectable={data.editable}
        />
      ))}
      <span className="line-clamp-2">{data.name}</span>
    </div>
  );
}

/** The sides of two boxes an arrow between them leaves and enters by. */
function sidesBetween(edit: GraphEdit, from: string, to: string) {
  const centre = (kcId: string) => {
    const box = edit.boxes.find((b) => b.kcId === kcId);
    const group = edit.groups.find((g) => g.id === box?.groupId);
    return {
      x: (group?.x ?? 0) + (box?.x ?? 0) + BOX_WIDTH / 2,
      y: (group?.y ?? 0) + (box?.y ?? 0) + BOX_HEIGHT / 2,
    };
  };
  const a = centre(from);
  const b = centre(to);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (Math.abs(dx) * BOX_HEIGHT >= Math.abs(dy) * BOX_WIDTH)
    return dx >= 0
      ? { source: "r", target: "l" }
      : { source: "l", target: "r" };
  return dy >= 0 ? { source: "b", target: "t" } : { source: "t", target: "b" };
}

function GroupNodeView({ data, selected }: NodeProps<GroupNode>) {
  return (
    <div className="size-full rounded-xl border border-dashed bg-muted/30">
      <NodeResizer
        isVisible={Boolean(selected) && data.editable}
        minWidth={MIN_GROUP_WIDTH}
        minHeight={MIN_GROUP_HEIGHT}
      />
      <div className="truncate px-4 py-2.5 text-sm font-semibold text-muted-foreground">
        {data.name || "Group"}
      </div>
    </div>
  );
}

export const nodeTypes: NodeTypes = { box: BoxNodeView, group: GroupNodeView };

/** A group's node id, which tells it from a box's, whose id is its KC's. */
export const GROUP_PREFIX = "group:";

/** The graph as nodes: each group before the boxes in it. */
export function flowNodes(
  edit: GraphEdit,
  selected: Selection,
  editable: boolean,
  names: Readonly<Record<string, string>>,
): Array<BoxNode | GroupNode> {
  const selectedId =
    selected?.kind === "group"
      ? GROUP_PREFIX + selected.id
      : selected?.kind === "box"
        ? selected.id
        : null;
  const groups = edit.groups.map((group): GroupNode => ({
    id: GROUP_PREFIX + group.id,
    type: "group",
    position: { x: group.x, y: group.y },
    width: group.width,
    height: group.height,
    selected: selectedId === GROUP_PREFIX + group.id,
    draggable: editable,
    selectable: editable,
    data: { name: group.name, editable },
  }));
  const boxes = edit.boxes.map((box): BoxNode => ({
    id: box.kcId,
    type: "box",
    position: { x: box.x, y: box.y },
    width: BOX_WIDTH,
    height: BOX_HEIGHT,
    ...(box.groupId !== null && { parentId: GROUP_PREFIX + box.groupId }),
    selected: selectedId === box.kcId,
    draggable: editable,
    selectable: editable,
    data: { name: names[box.kcId] ?? "", editable },
  }));
  return [...groups, ...boxes];
}

/** The arrows as edges, those the last comparison called wrong in red. */
export function flowEdges(
  edit: GraphEdit,
  selected: Selection,
  editable: boolean,
  names: Readonly<Record<string, string>>,
  wrongReason: ReadonlyMap<string, string>,
): Edge[] {
  return edit.arrows.map((arrow): Edge => {
    const sides = sidesBetween(edit, arrow.from, arrow.to);
    return {
      id: arrow.id,
      source: arrow.from,
      target: arrow.to,
      sourceHandle: sides.source,
      targetHandle: sides.target,
      label: shortLabel(
        wrongReason.has(arrow.id) ? `${arrow.text} (wrong)`.trim() : arrow.text,
        selected?.kind === "arrow" && selected.id === arrow.id,
      ),
      labelStyle: { fontSize: 11 },
      labelBgStyle: { fill: "var(--background)", fillOpacity: 0.95 },
      labelBgPadding: [4, 2],
      labelBgBorderRadius: 4,
      ariaLabel: `${names[arrow.from] ?? ""} to ${names[arrow.to] ?? ""}: ${arrow.text}`,
      markerEnd: { type: MarkerType.ArrowClosed },
      selected: selected?.kind === "arrow" && selected.id === arrow.id,
      selectable: editable,
      deletable: editable,
      focusable: true,
      ...(wrongReason.has(arrow.id) && {
        className: "text-destructive [&_path]:stroke-destructive",
      }),
    };
  });
}

const LABEL_LENGTH = 22;

/** An arrow's text kept short on the canvas so it does not cover boxes; the whole text shows when the arrow is selected. */
function shortLabel(text: string, whole: boolean) {
  return whole || text.length <= LABEL_LENGTH
    ? text
    : `${text.slice(0, LABEL_LENGTH - 1)}…`;
}

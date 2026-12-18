import { z } from "zod";

/**
 * The Student's concept graph of a Course: a box for each KC they
 * placed, named groups, arrows with what they mean, and the last comparison
 * with the Materials. It is read and written as a whole. The AI never edits
 * it: a comparison only marks what it looked at.
 *
 * What the page shows is calculated on every read: a KC that left the map
 * disappears with its arrows and returns with them, and the KCs of written
 * chapters that have no box lie beside the graph as loose boxes.
 */

const id = z.string().min(1).max(100);
const coordinate = z.number().finite();

const boxSchema = z.object({
  kcId: id,
  x: coordinate,
  y: coordinate,
  /** Its group; the position is then relative to the group. */
  groupId: id.nullable(),
});

const groupSchema = z.object({
  id,
  name: z.string().max(200),
  x: coordinate,
  y: coordinate,
  width: coordinate,
  height: coordinate,
  /** Compared as it is: same name, same boxes. */
  compared: z.boolean(),
});

const arrowSchema = z.object({
  id,
  /** KC ids. */
  from: id,
  to: id,
  /** What the connection means; may be empty. */
  text: z.string().max(500),
  /** Compared as it is: same ends, same text. */
  compared: z.boolean(),
});

const comparisonSchema = z.object({
  at: z.string(),
  /** Arrows that contradict the map or a chapter, with why. */
  wrong: z.array(z.object({ arrowId: id, reason: z.string() })),
  /** At most two important connections that are missing. */
  missing: z.array(z.object({ from: id, to: id, text: z.string() })).max(2),
});

export const graphSchema = z.object({
  boxes: z.array(boxSchema).max(2000),
  groups: z.array(groupSchema).max(500),
  arrows: z.array(arrowSchema).max(4000),
  comparison: comparisonSchema.nullable(),
});

export type Graph = z.infer<typeof graphSchema>;
type GraphBox = z.infer<typeof boxSchema>;
type GraphGroup = z.infer<typeof groupSchema>;
export type GraphArrow = z.infer<typeof arrowSchema>;
type GraphComparison = z.infer<typeof comparisonSchema>;

/**
 * What the editor saves: the graph as it shows it, without the comparison.
 * A save parses what it gets with it.
 */
export const graphEditSchema = z.object({
  boxes: z.array(boxSchema).max(2000),
  groups: z.array(groupSchema.omit({ compared: true })).max(500),
  arrows: z.array(arrowSchema.omit({ compared: true })).max(4000),
});

export type GraphEdit = z.infer<typeof graphEditSchema>;

export const EMPTY_GRAPH: Graph = {
  boxes: [],
  groups: [],
  arrows: [],
  comparison: null,
};

/** The KC ids in each group, sorted, so two graphs can be compared. */
function membersOf(boxes: readonly GraphBox[]): Map<string, string> {
  const members = new Map<string, string[]>();
  for (const box of boxes) {
    if (box.groupId === null) continue;
    members.set(box.groupId, [...(members.get(box.groupId) ?? []), box.kcId]);
  }
  return new Map(
    [...members].map(([groupId, kcIds]) => [groupId, kcIds.toSorted().join()]),
  );
}

/**
 * The graph a save stores: the edit, cleaned of what names nothing, with the
 * boxes and arrows of KCs that left the map kept from the stored graph,
 * since the editor doesn't show them. An arrow or group stays compared only
 * if it is unchanged since the comparison.
 *
 * `mapKcIds`: the KCs of the current map; a box for any other KC is dropped.
 */
export function graphToSave(
  stored: Graph,
  edit: GraphEdit,
  mapKcIds: ReadonlySet<string>,
): Graph {
  const hidden = stored.boxes.filter((box) => !mapKcIds.has(box.kcId));
  const hiddenIds = new Set(hidden.map((box) => box.kcId));

  const groups = uniqueBy(edit.groups, (group) => group.id);
  const groupIds = new Set(groups.map((group) => group.id));
  const boxes = [
    ...uniqueBy(
      edit.boxes.filter((box) => mapKcIds.has(box.kcId)),
      (box) => box.kcId,
    ),
    ...hidden,
  ].map((box) =>
    box.groupId === null || groupIds.has(box.groupId)
      ? box
      : { ...box, groupId: null },
  );
  const boxIds = new Set(boxes.map((box) => box.kcId));
  const arrows = [
    ...edit.arrows.filter(
      (arrow) =>
        arrow.from !== arrow.to &&
        boxIds.has(arrow.from) &&
        boxIds.has(arrow.to) &&
        !hiddenIds.has(arrow.from) &&
        !hiddenIds.has(arrow.to),
    ),
    ...stored.arrows.filter(
      (arrow) => hiddenIds.has(arrow.from) || hiddenIds.has(arrow.to),
    ),
  ];

  const storedArrows = new Map(stored.arrows.map((a) => [a.id, a]));
  const storedGroups = new Map(stored.groups.map((g) => [g.id, g]));
  const storedMembers = membersOf(stored.boxes);
  const members = membersOf(boxes);
  return {
    boxes,
    groups: groups.map((group) => {
      const before = storedGroups.get(group.id);
      return {
        ...group,
        compared:
          before?.compared === true &&
          before.name === group.name &&
          storedMembers.get(group.id) === members.get(group.id),
      };
    }),
    arrows: uniqueBy(arrows, (arrow) => arrow.id).map((arrow) => {
      const before = storedArrows.get(arrow.id);
      return {
        ...arrow,
        compared:
          before?.compared === true &&
          before.from === arrow.from &&
          before.to === arrow.to &&
          before.text === arrow.text,
      };
    }),
    comparison: stored.comparison,
  };
}

function uniqueBy<T>(items: readonly T[], key: (item: T) => string): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const value = key(item);
    if (seen.has(value)) return false;
    seen.add(value);
    return true;
  });
}

/** What the next comparison looks at. */
export type NewPart = {
  arrows: GraphArrow[];
  /** Each group with the KC ids in it. */
  groups: Array<{ id: string; name: string; kcIds: string[] }>;
  /** The KCs the new arrows and groups touch. */
  kcIds: string[];
};

/**
 * The arrows and groups that are new or changed since the last comparison,
 * among those the page shows, and the boxes they touch. Empty when nothing
 * is new: Compare is off then.
 */
export function newSinceComparison(view: GraphView): NewPart {
  const arrows = view.arrows.filter((arrow) => !arrow.compared);
  const groups = view.groups
    .filter((group) => !group.compared)
    .map((group) => ({
      id: group.id,
      name: group.name,
      kcIds: view.boxes
        .filter((box) => box.groupId === group.id)
        .map((box) => box.kcId),
    }));
  const kcIds = [
    ...new Set([
      ...arrows.flatMap((arrow) => [arrow.from, arrow.to]),
      ...groups.flatMap((group) => group.kcIds),
    ]),
  ];
  return { arrows, groups, kcIds };
}

/** The graph as the page shows it. */
export type GraphView = {
  boxes: GraphBox[];
  groups: GraphGroup[];
  arrows: GraphArrow[];
  /** KCs of written chapters without a box, in the order given. */
  loose: string[];
  /** Arrows of the last comparison that contradict, still unchanged. */
  wrong: GraphComparison["wrong"];
  /** The missing connections of the last comparison, between shown KCs. */
  missing: GraphComparison["missing"];
};

/**
 * What the page shows of a stored graph: only boxes of KCs in the current
 * map and arrows between them, and as loose boxes the KCs of written
 * chapters (`chapterKcIds`) that have no box.
 */
export function graphView(
  graph: Graph,
  mapKcIds: ReadonlySet<string>,
  chapterKcIds: readonly string[],
): GraphView {
  const boxes = graph.boxes.filter((box) => mapKcIds.has(box.kcId));
  const placed = new Set(graph.boxes.map((box) => box.kcId));
  const arrows = graph.arrows.filter(
    (arrow) => mapKcIds.has(arrow.from) && mapKcIds.has(arrow.to),
  );
  const marked = new Map(
    arrows.filter((arrow) => arrow.compared).map((a) => [a.id, a]),
  );
  return {
    boxes,
    groups: graph.groups,
    arrows,
    loose: [
      ...new Set(
        chapterKcIds.filter((kcId) => mapKcIds.has(kcId) && !placed.has(kcId)),
      ),
    ],
    wrong: (graph.comparison?.wrong ?? []).filter((w) => marked.has(w.arrowId)),
    missing: (graph.comparison?.missing ?? []).filter(
      (m) => mapKcIds.has(m.from) && mapKcIds.has(m.to),
    ),
  };
}

/** The most missing connections a comparison names. */
export const MOST_MISSING = 2;

/** What the `graph` call answered, in the graph's own ids. */
export type CallVerdict = {
  wrong: Array<{ arrowId: string; reason: string }>;
  missing: Array<{ from: string; to: string; text: string }>;
};

/**
 * Keeps of a call's answer only what names an arrow it was given or two of
 * the boxes it was given: a missing connection that joins a box to itself
 * or that an arrow already draws is dropped, and at most two stay.
 */
export function keepKnown(
  verdict: CallVerdict,
  part: NewPart,
  boxIds: ReadonlySet<string>,
  arrows: readonly GraphArrow[],
): CallVerdict {
  const sent = new Set(part.arrows.map((arrow) => arrow.id));
  const drawn = new Set(
    arrows.flatMap((arrow) => [
      `${arrow.from}>${arrow.to}`,
      `${arrow.to}>${arrow.from}`,
    ]),
  );
  return {
    wrong: uniqueBy(
      verdict.wrong.filter((w) => sent.has(w.arrowId)),
      (w) => w.arrowId,
    ),
    missing: uniqueBy(
      verdict.missing.filter(
        (m) =>
          m.from !== m.to &&
          boxIds.has(m.from) &&
          boxIds.has(m.to) &&
          !drawn.has(`${m.from}>${m.to}`),
      ),
      (m) => [m.from, m.to].toSorted().join(),
    ).slice(0, MOST_MISSING),
  };
}

/**
 * The graph with a comparison applied: what was compared and is still the
 * same is marked as compared, its wrong arrows replace the earlier ones of
 * these arrows, and its missing connections replace the earlier ones. The
 * graph may have changed since `part` was taken; a changed arrow or group
 * stays new.
 */
export function withComparison(
  graph: Graph,
  part: NewPart,
  verdict: CallVerdict,
  at: string,
): Graph {
  const sentArrows = new Map(part.arrows.map((arrow) => [arrow.id, arrow]));
  const sentGroups = new Map(part.groups.map((group) => [group.id, group]));
  const members = membersOf(graph.boxes);
  const arrows = graph.arrows.map((arrow) => {
    const sent = sentArrows.get(arrow.id);
    const same =
      sent !== undefined &&
      sent.from === arrow.from &&
      sent.to === arrow.to &&
      sent.text === arrow.text;
    return same ? { ...arrow, compared: true } : arrow;
  });
  const groups = graph.groups.map((group) => {
    const sent = sentGroups.get(group.id);
    const same =
      sent !== undefined &&
      sent.name === group.name &&
      sent.kcIds.toSorted().join() === (members.get(group.id) ?? "");
    return same ? { ...group, compared: true } : group;
  });
  const marked = new Set(
    arrows.filter((arrow) => arrow.compared).map((a) => a.id),
  );
  const wrong = [
    ...(graph.comparison?.wrong ?? []).filter(
      (w) => !sentArrows.has(w.arrowId),
    ),
    ...verdict.wrong,
  ].filter((w) => marked.has(w.arrowId));
  return {
    ...graph,
    arrows,
    groups,
    comparison: { at, wrong, missing: verdict.missing },
  };
}

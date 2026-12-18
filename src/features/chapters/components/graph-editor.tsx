"use client";

import "@xyflow/react/dist/style.css";
import {
  Background,
  ConnectionMode,
  Controls,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Connection,
  type OnEdgesChange,
  type OnNodesChange,
} from "@xyflow/react";
import { Loader2Icon } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  GROUP_PREFIX,
  flowEdges,
  flowNodes,
  nodeTypes,
  type BoxNode,
  type GroupNode,
} from "@/features/chapters/components/graph-nodes";
import {
  Findings,
  NewIdeas,
  SelectedPanel,
  type Selection,
} from "@/features/chapters/components/graph-panels";
import {
  BOX_HEIGHT,
  BOX_WIDTH,
  addGroup,
  changeGroup,
  connect,
  moveBox,
  placeBox,
  removeArrow,
  removeBox,
  removeGroup,
  settleBox,
} from "@/features/chapters/domain/graph-edit";
import type { GraphEdit } from "@/features/chapters/domain/graph";
import {
  compareGraphChanges,
  saveGraphChanges,
} from "@/features/chapters/server/actions";
import type { GraphPage } from "@/features/chapters/server/graph";
import { useWideScreen } from "@/features/chapters/hooks/use-wide-screen";

/** How long after the last change the graph is saved. */
const SAVE_DELAY_MS = 1000;

/** What the editor knows besides the graph itself. */

type Marks = Pick<GraphPage, "canCompare" | "wrong" | "missing">;

function toEdit(page: GraphPage): GraphEdit {
  return {
    boxes: page.boxes,
    groups: page.groups.map(({ id, name, x, y, width, height }) => ({
      id,
      name,
      x,
      y,
      width,
      height,
    })),
    arrows: page.arrows.map(({ id, from, to, text }) => ({
      id,
      from,
      to,
      text,
    })),
  };
}

/**
 * The Student's concept graph of a Course: loose boxes lie beside the
 * canvas, and they build the graph there with boxes, named groups and
 * arrows with text on them. Everything is saved a second after the last
 * change. Compare marks new arrows that contradict the Materials. On a
 * phone the graph can only be viewed.
 */
export function GraphEditor({
  courseId,
  page,
}: {
  courseId: string;
  page: GraphPage;
}) {
  return (
    <ReactFlowProvider>
      <Editor courseId={courseId} page={page} />
    </ReactFlowProvider>
  );
}

function Editor({ courseId, page }: { courseId: string; page: GraphPage }) {
  const wide = useWideScreen();
  const flow = useReactFlow();
  const [edit, setEdit] = useState(() => toEdit(page));
  const [names, setNames] = useState(page.names);
  const [marks, setMarks] = useState<Marks>(page);
  const [selected, setSelected] = useState<Selection>(null);
  const [saveState, setSaveState] = useState<"saved" | "saving" | "failed">(
    "saved",
  );
  const [notice, setNotice] = useState<string | null>(null);
  const [comparing, setComparing] = useState(false);

  const version = useRef(page.version);
  const latest = useRef(edit);
  const dirty = useRef(false);
  const inflight = useRef<Promise<boolean> | null>(null);
  useEffect(() => {
    latest.current = edit;
  }, [edit]);

  const editable = wide === true && !comparing;
  const name = (kcId: string) => names[kcId] ?? "";

  /** Changes the graph as the Student did, and saves it soon. */
  const change = useCallback((step: (current: GraphEdit) => GraphEdit) => {
    dirty.current = true;
    setEdit(step);
  }, []);

  /** Takes a graph the server holds, which is newer than the editor's. */
  const load = useCallback((newer: GraphPage) => {
    dirty.current = false;
    version.current = newer.version;
    setEdit(toEdit(newer));
    setNames(newer.names);
    setMarks(newer);
    setSelected(null);
    setNotice(
      "The graph was changed in another window. The newer one is shown.",
    );
  }, []);

  /** Saves what changed; false when the graph was not saved. */
  const save = useCallback(async (): Promise<boolean> => {
    if (inflight.current) await inflight.current;
    if (!dirty.current) return true;
    dirty.current = false;
    const run = (async () => {
      setSaveState("saving");
      try {
        const result = await saveGraphChanges({
          courseId,
          version: version.current,
          edit: latest.current,
        });
        if (!result.ok) throw new Error(result.message);
        if (!result.data.saved) {
          load(result.data.graph);
          setSaveState("saved");
          return false;
        }
        const saved = result.data;
        version.current = saved.version;
        setMarks((current) => ({ ...current, ...saved.compare }));
        setSaveState(dirty.current ? "saving" : "saved");
        return true;
      } catch {
        dirty.current = true;
        setSaveState("failed");
        return false;
      }
    })();
    inflight.current = run;
    const done = await run;
    inflight.current = null;
    return done;
  }, [courseId, load]);

  useEffect(() => {
    if (!dirty.current) return;
    const timer = setTimeout(() => void save(), SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [edit, save]);
  // Leaving the page saves what is still waiting.
  useEffect(
    () => () => {
      if (dirty.current) void save();
    },
    [save],
  );

  const compare = async () => {
    setComparing(true);
    setNotice(null);
    try {
      if (!(await save())) return;
      const result = await compareGraphChanges({
        courseId,
        version: version.current,
      });
      if (!result.ok) {
        setNotice(result.message);
        return;
      }
      const { outcome, graph } = result.data;
      if (outcome === "stale") return load(graph);
      version.current = graph.version;
      setMarks(graph);
      if (outcome === "failed")
        setNotice("Compare did not work. Try again in a moment.");
      else if (outcome === "daily-limit")
        setNotice("Today's limit is reached. Compare again tomorrow.");
    } catch {
      setNotice("Compare did not work. Try again in a moment.");
    } finally {
      setComparing(false);
    }
  };

  const wrongReason = useMemo(
    () => new Map(marks.wrong.map((w) => [w.arrowId, w.reason])),
    [marks.wrong],
  );

  const nodes = useMemo(
    () => flowNodes(edit, selected, editable, names),
    [edit, selected, editable, names],
  );
  const edges = useMemo(
    () => flowEdges(edit, selected, editable, names, wrongReason),
    [edit, selected, editable, names, wrongReason],
  );

  const onNodesChange: OnNodesChange<BoxNode | GroupNode> = (changes) => {
    for (const nodeChange of changes) {
      const id = nodeChange.id;
      const groupId = id.startsWith(GROUP_PREFIX)
        ? id.slice(GROUP_PREFIX.length)
        : null;
      if (nodeChange.type === "position" && nodeChange.position) {
        const at = nodeChange.position;
        change((current) =>
          groupId
            ? changeGroup(current, groupId, at)
            : moveBox(current, id, at),
        );
      } else if (
        nodeChange.type === "dimensions" &&
        nodeChange.setAttributes &&
        nodeChange.dimensions &&
        groupId
      ) {
        const { width, height } = nodeChange.dimensions;
        change((current) => changeGroup(current, groupId, { width, height }));
      } else if (nodeChange.type === "remove") {
        change((current) =>
          groupId ? removeGroup(current, groupId) : removeBox(current, id),
        );
      } else if (nodeChange.type === "select") {
        setSelected((current) =>
          nodeChange.selected
            ? groupId
              ? { kind: "group", id: groupId }
              : { kind: "box", id }
            : current && current.id === (groupId ?? id)
              ? null
              : current,
        );
      }
    }
  };

  const onEdgesChange: OnEdgesChange = (changes) => {
    for (const edgeChange of changes) {
      if (edgeChange.type === "remove")
        change((current) => removeArrow(current, edgeChange.id));
      else if (edgeChange.type === "select")
        setSelected((current) =>
          edgeChange.selected
            ? { kind: "arrow", id: edgeChange.id }
            : current?.id === edgeChange.id
              ? null
              : current,
        );
    }
  };

  const onConnect = (connection: Connection) =>
    change((current) =>
      connect(
        current,
        crypto.randomUUID(),
        connection.source,
        connection.target,
      ),
    );

  const placed = new Set(edit.boxes.map((box) => box.kcId));
  const loose = Object.keys(names).filter((kcId) => !placed.has(kcId));

  const canvas = useRef<HTMLDivElement>(null);
  const touched = useRef(false);
  // The view fits the graph again while the canvas settles to its size, until
  // the Student moves it.
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      if (!touched.current) void flow.fitView({ maxZoom: 1, padding: "10%" });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [flow, wide]);
  const landed = useRef(false);
  // A new idea lands in view: the view fits the whole graph once it is placed.
  useEffect(() => {
    if (!landed.current) return;
    landed.current = false;
    void flow.fitView({ maxZoom: 1, padding: "10%", duration: 200 });
  }, [edit, flow]);

  /** Puts a loose box on the canvas and selects it. */
  const place = (
    kcId: string,
    where?: { at?: { x: number; y: number }; groupId?: string },
  ) => {
    landed.current = true;
    change((current) => placeBox(current, kcId, where));
    setSelected({ kind: "box", id: kcId });
  };

  if (wide === null)
    return (
      <div
        aria-hidden
        className="min-h-96 flex-1 animate-pulse rounded-xl border bg-muted/30"
      />
    );

  const findings = (
    <>
      {notice && (
        <p role="alert" className="text-sm text-destructive">
          {notice}
        </p>
      )}
      <Findings
        wrong={marks.wrong.flatMap((w) => {
          const arrow = edit.arrows.find((a) => a.id === w.arrowId);
          return arrow
            ? [
                {
                  id: w.arrowId,
                  from: name(arrow.from),
                  to: name(arrow.to),
                  text: arrow.text,
                  reason: w.reason,
                },
              ]
            : [];
        })}
        missing={marks.missing.map((m) => ({
          from: name(m.from),
          to: name(m.to),
          text: m.text,
        }))}
      />
    </>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto lg:overflow-visible">
      {wide === false && (
        <p className="rounded-md border px-3 py-2 text-sm text-muted-foreground">
          The graph can only be viewed on a small screen. New ideas wait until
          you open it on a larger one.
        </p>
      )}
      <div className="flex min-h-0 flex-1 flex-col gap-4 lg:flex-row">
        <div
          ref={canvas}
          className="min-h-[55svh] min-w-0 flex-1 lg:min-h-0"
          onDragOver={(event) => {
            if (editable) event.preventDefault();
          }}
          onDrop={(event) => {
            const kcId = event.dataTransfer.getData("text/kc");
            if (!editable || !kcId || placed.has(kcId)) return;
            event.preventDefault();
            const at = flow.screenToFlowPosition({
              x: event.clientX,
              y: event.clientY,
            });
            place(kcId, {
              at: { x: at.x - BOX_WIDTH / 2, y: at.y - BOX_HEIGHT / 2 },
            });
          }}
        >
          <ReactFlow
            aria-label="Graph"
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onNodeDragStop={(_event, node) => {
              if (node.type === "box") change((c) => settleBox(c, node.id));
            }}
            onBeforeDelete={async ({ nodes: doomed, edges: doomedEdges }) => {
              // Deleting a group frees its boxes, it does not delete them.
              const groupIds = new Set(
                doomed.filter((n) => n.type === "group").map((n) => n.id),
              );
              return {
                nodes: doomed.filter(
                  (n) => !(n.parentId && groupIds.has(n.parentId)),
                ),
                edges: doomedEdges,
              };
            }}
            deleteKeyCode={["Backspace", "Delete"]}
            connectionMode={ConnectionMode.Loose}
            nodesDraggable={editable}
            nodesConnectable={editable}
            elementsSelectable={editable}
            nodesFocusable
            edgesFocusable
            fitView
            fitViewOptions={{ maxZoom: 1, padding: "10%" }}
            onMoveStart={(event) => {
              if (event) touched.current = true;
            }}
            minZoom={0.1}
            proOptions={{ hideAttribution: true }}
            className="rounded-xl border"
          >
            <Background />
            <Controls showInteractive={false} />
          </ReactFlow>
        </div>

        {wide ? (
          <aside className="flex w-full flex-col gap-4 lg:w-80 lg:shrink-0 lg:overflow-y-auto">
            <div className="flex flex-wrap items-center gap-3">
              <Button
                disabled={comparing || !marks.canCompare}
                onClick={() => void compare()}
              >
                {comparing && <Loader2Icon className="animate-spin" />}
                Compare
              </Button>
              <p role="status" className="text-sm text-muted-foreground">
                {saveState === "saving"
                  ? "Saving…"
                  : saveState === "failed"
                    ? "Could not be saved. It is tried again with your next change."
                    : "Saved"}
              </p>
            </div>
            {findings}
            <NewIdeas
              edit={edit}
              name={name}
              editable={editable}
              loose={loose}
              place={place}
              addGroup={() => {
                const id = crypto.randomUUID();
                change((current) => addGroup(current, id, ""));
                setSelected({ kind: "group", id });
              }}
            />
            <SelectedPanel
              edit={edit}
              name={name}
              editable={editable}
              change={change}
              select={setSelected}
              selected={selected}
              wrongReason={wrongReason}
            />
          </aside>
        ) : (
          findings
        )}
      </div>
    </div>
  );
}

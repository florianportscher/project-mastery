import "server-only";
import {
  graphCallSchema,
  graphSettings,
  type GraphCallInput,
} from "@/features/chapters/ai/graph";
import {
  EMPTY_GRAPH,
  graphEditSchema,
  graphSchema,
  graphToSave,
  graphView,
  keepKnown,
  newSinceComparison,
  withComparison,
  type CallVerdict,
  type Graph,
  type GraphEdit,
  type GraphView,
  type NewPart,
} from "@/features/chapters/domain/graph";
import { loadCourseLanguage } from "@/features/ingestion/server";
import { meteredStream } from "@/features/usage/server";
import { allRows } from "@/lib/supabase/all-rows";
import { UNIQUE_VIOLATION } from "@/lib/supabase/error-codes";
import { failed } from "@/lib/supabase/failed";
import type { Json } from "@/lib/supabase/database.types";
import type { Supabase } from "@/lib/supabase/types";

/**
 * The Student's graph of a Course (#629): reading it as the page shows it,
 * saving it as a whole with a version number, and Compare, which runs the
 * `graph` call on what is new since the last comparison. Each runs on the
 * Student's session client.
 */

/** A chapter's KCs lie beside the graph once its text is written. */
const WRITTEN = ["checking", "checked", "unchecked"];

/** How often a comparison is stored again when the graph changed meanwhile. */
const MAX_STORE_RUNS = 3;

/** The graph as the page shows it, with what it needs to draw it. */
export type GraphPage = GraphView & {
  /** 0 before the first save. */
  version: number;
  /** The name of each KC the page shows. */
  names: Record<string, string>;
  /** Something is new since the last comparison. */
  canCompare: boolean;
};

type StoredGraph = { graph: Graph; version: number; owner: string | null };

async function loadStored(
  supabase: Supabase,
  courseId: string,
): Promise<StoredGraph> {
  const { data, error } = await supabase
    .from("graphs")
    .select("boxes, groups, arrows, comparison, version, owner")
    .eq("course_id", courseId)
    .maybeSingle();
  if (error) failed("Loading the graph", error);
  if (!data) return { graph: EMPTY_GRAPH, version: 0, owner: null };
  const { version, owner, ...graph } = data;
  return { graph: graphSchema.parse(graph), version, owner };
}

type MapKc = { id: string; name: string; description: string };

/** The KCs of the current map, and those of written chapters in order. */
async function loadKcs(supabase: Supabase, courseId: string) {
  const [kcs, taught] = await Promise.all([
    allRows("Loading the KCs", (from, to) =>
      supabase
        .from("kcs")
        .select("id, name, description")
        .eq("course_id", courseId)
        .is("retired_at", null)
        .order("position")
        .range(from, to),
    ),
    allRows("Loading the chapters' KCs", (from, to) =>
      supabase
        .from("chapter_kcs")
        .select("kc_id, chapters!inner(status, created_at)")
        .eq("course_id", courseId)
        .in("chapters.status", WRITTEN)
        .order("chapter_id")
        .order("position")
        .range(from, to),
    ),
  ]);
  const chapterKcIds = taught
    .toSorted((a, b) =>
      a.chapters.created_at.localeCompare(b.chapters.created_at),
    )
    .map((row) => row.kc_id);
  return {
    kcs: new Map<string, MapKc>(kcs.map((kc) => [kc.id, kc])),
    chapterKcIds,
  };
}

async function loadState(supabase: Supabase, courseId: string) {
  const [stored, { kcs, chapterKcIds }] = await Promise.all([
    loadStored(supabase, courseId),
    loadKcs(supabase, courseId),
  ]);
  const mapKcIds = new Set(kcs.keys());
  const view = graphView(stored.graph, mapKcIds, chapterKcIds);
  return { stored, kcs, mapKcIds, chapterKcIds, view };
}

function pageOf(
  view: GraphView,
  version: number,
  kcs: ReadonlyMap<string, MapKc>,
): GraphPage {
  const part = newSinceComparison(view);
  const shown = [...view.boxes.map((box) => box.kcId), ...view.loose];
  return {
    ...view,
    version,
    names: Object.fromEntries(
      shown.map((kcId) => [kcId, kcs.get(kcId)?.name ?? ""]),
    ),
    canCompare: part.arrows.length > 0 || part.groups.length > 0,
  };
}

/** The Student's graph of a Course as the page shows it. */
export async function getGraph(
  supabase: Supabase,
  courseId: string,
): Promise<GraphPage> {
  const { stored, kcs, view } = await loadState(supabase, courseId);
  return pageOf(view, stored.version, kcs);
}

export type SaveOutcome =
  /** `compare`: what Compare would look at and what the last one found. */
  | {
      saved: true;
      version: number;
      compare: Pick<GraphPage, "canCompare" | "wrong" | "missing">;
    }
  /** The graph was saved from another tab meanwhile: this is the newer one. */
  | { saved: false; graph: GraphPage };

/**
 * Saves the graph as the editor shows it, if it was loaded at `version`.
 * A save from an older version is refused, with the newer graph.
 */
export async function saveGraph(
  supabase: Supabase,
  courseId: string,
  version: number,
  edit: GraphEdit,
): Promise<SaveOutcome> {
  const { stored, kcs, mapKcIds, chapterKcIds, view } = await loadState(
    supabase,
    courseId,
  );
  if (stored.version !== version)
    return { saved: false, graph: pageOf(view, stored.version, kcs) };
  const graph = graphToSave(
    stored.graph,
    graphEditSchema.parse(edit),
    mapKcIds,
  );
  if (await storeGraph(supabase, courseId, version, graph)) {
    const { canCompare, wrong, missing } = pageOf(
      graphView(graph, mapKcIds, chapterKcIds),
      version + 1,
      kcs,
    );
    return {
      saved: true,
      version: version + 1,
      compare: { canCompare, wrong, missing },
    };
  }
  return { saved: false, graph: await getGraph(supabase, courseId) };
}

/** Stores the graph if it is still at `version`; false when it is not. */
async function storeGraph(
  supabase: Supabase,
  courseId: string,
  version: number,
  graph: Graph,
): Promise<boolean> {
  const columns = {
    boxes: graph.boxes,
    groups: graph.groups,
    arrows: graph.arrows,
    comparison: graph.comparison as Json,
    version: version + 1,
  };
  if (version === 0) {
    const { error } = await supabase
      .from("graphs")
      .insert({ course_id: courseId, ...columns });
    // Another tab saved the first version meanwhile.
    if (error?.code === UNIQUE_VIOLATION) return false;
    if (error) failed("Saving the graph", error);
    return true;
  }
  const { data, error } = await supabase
    .from("graphs")
    .update({ ...columns, updated_at: new Date().toISOString() })
    .eq("course_id", courseId)
    .eq("version", version)
    .select("course_id");
  if (error) failed("Saving the graph", error);
  return data.length > 0;
}

export type CompareOutcome = {
  outcome:
    | "compared"
    /** The graph changed since the page loaded it: this is the newer one. */
    | "stale"
    /** Nothing is new since the last comparison. */
    | "nothing-new"
    | "daily-limit"
    /** The call failed: the page keeps Compare. */
    | "failed";
  graph: GraphPage;
};

/**
 * Compare: the `graph` call looks at the arrows and groups that are new or
 * changed since the last comparison, and code stores which arrows
 * contradict and at most two missing connections. It marks only what it
 * looked at and never changes a box, group or arrow.
 */
export async function compareGraph(
  supabase: Supabase,
  courseId: string,
  version: number,
): Promise<CompareOutcome> {
  const { stored, kcs, view } = await loadState(supabase, courseId);
  const page = () => pageOf(view, stored.version, kcs);
  if (stored.version !== version) return { outcome: "stale", graph: page() };
  const part = newSinceComparison(view);
  // Nothing was saved yet, or nothing is new.
  if (!stored.owner || (part.arrows.length === 0 && part.groups.length === 0))
    return { outcome: "nothing-new", graph: page() };

  let verdict: CallVerdict = { wrong: [], missing: [] };
  if (part.kcIds.length > 0) {
    const answer = await callGraph(
      supabase,
      courseId,
      stored.owner,
      view,
      part,
      kcs,
    );
    if (answer === "daily-limit" || answer === "failed")
      return { outcome: answer, graph: page() };
    verdict = answer;
  }

  const at = new Date().toISOString();
  for (let run = 0; run < MAX_STORE_RUNS; run += 1) {
    const latest = await loadStored(supabase, courseId);
    const graph = withComparison(latest.graph, part, verdict, at);
    if (await storeGraph(supabase, courseId, latest.version, graph))
      return { outcome: "compared", graph: await getGraph(supabase, courseId) };
  }
  return { outcome: "failed", graph: await getGraph(supabase, courseId) };
}

/** Runs the `graph` call and returns its answer in the graph's own ids. */
async function callGraph(
  supabase: Supabase,
  courseId: string,
  owner: string,
  view: GraphView,
  part: NewPart,
  kcs: ReadonlyMap<string, MapKc>,
): Promise<CallVerdict | "daily-limit" | "failed"> {
  const touched = new Set(part.kcIds);
  const links = await allRows("Loading the prerequisites", (from, to) =>
    supabase
      .from("prerequisite_links")
      .select("from_kc, to_kc")
      .eq("course_id", courseId)
      .order("from_kc")
      .order("to_kc")
      .range(from, to),
  );
  const prerequisites = links.filter(
    (p) => touched.has(p.from_kc) || touched.has(p.to_kc),
  );
  // The touched boxes, and placed boxes a prerequisite links them to.
  const placed = new Set(view.boxes.map((box) => box.kcId));
  const boxIds = [
    ...part.kcIds,
    ...new Set(
      prerequisites
        .flatMap((p) => [p.from_kc, p.to_kc])
        .filter((id) => placed.has(id) && !touched.has(id)),
    ),
  ];
  const ref = new Map(boxIds.map((id, index) => [id, `B${index + 1}`]));
  const arrowRef = new Map(
    part.arrows.map((arrow, index) => [arrow.id, `A${index + 1}`]),
  );
  const [topics, chapters, language] = await Promise.all([
    loadTopicNames(supabase, boxIds),
    loadChapterTexts(supabase, courseId, part.kcIds),
    loadCourseLanguage(supabase, courseId),
  ]);
  const sent = new Set(part.arrows.map((arrow) => arrow.id));
  const input: GraphCallInput = {
    language: language.name,
    boxes: boxIds.map((id) => ({
      ref: ref.get(id)!,
      name: kcs.get(id)?.name ?? "",
      description: kcs.get(id)?.description ?? "",
      topics: topics.get(id) ?? [],
    })),
    prerequisites: prerequisites
      .filter((p) => ref.has(p.from_kc) && ref.has(p.to_kc))
      .map((p) => ({ from: ref.get(p.from_kc)!, to: ref.get(p.to_kc)! })),
    groups: part.groups.map((group) => ({
      name: group.name,
      boxes: group.kcIds.map((id) => ref.get(id)!),
    })),
    arrows: part.arrows.map((arrow) => ({
      ref: arrowRef.get(arrow.id)!,
      from: ref.get(arrow.from)!,
      to: ref.get(arrow.to)!,
      text: arrow.text,
    })),
    otherArrows: view.arrows
      .filter(
        (arrow) =>
          !sent.has(arrow.id) && ref.has(arrow.from) && ref.has(arrow.to),
      )
      .map((arrow) => ({
        from: ref.get(arrow.from)!,
        to: ref.get(arrow.to)!,
        text: arrow.text,
      })),
    chapters,
  };

  let answer;
  try {
    const result = await meteredStream(
      supabase,
      {
        studentId: owner,
        task: "tutoring",
        traceName: "graph",
        metadata: { courseId },
      },
      { ...graphSettings(input), maxRetries: 1 },
    );
    if (!result) return "daily-limit";
    answer = graphCallSchema.parse(await result.output);
  } catch (error) {
    console.warn(
      `The graph call failed: ${error instanceof Error ? error.message : String(error)}`,
    );
    return "failed";
  }
  const kcOf = new Map([...ref].map(([id, short]) => [short, id]));
  const arrowOf = new Map([...arrowRef].map(([id, short]) => [short, id]));
  return keepKnown(
    {
      wrong: answer.wrong.map((w) => ({
        arrowId: arrowOf.get(w.arrow) ?? "",
        reason: w.reason.trim(),
      })),
      missing: answer.missing.map((m) => ({
        from: kcOf.get(m.from) ?? "",
        to: kcOf.get(m.to) ?? "",
        text: m.text.trim(),
      })),
    },
    part,
    new Set(boxIds),
    view.arrows,
  );
}

/** The names of the Topics each KC belongs to. */
async function loadTopicNames(
  supabase: Supabase,
  kcIds: string[],
): Promise<Map<string, string[]>> {
  const { data, error } = await supabase
    .from("topic_kcs")
    .select("kc_id, topics(name)")
    .in("kc_id", kcIds);
  if (error) failed("Loading the Topics", error);
  const names = new Map<string, string[]>();
  for (const row of data) {
    if (!row.topics) continue;
    names.set(row.kc_id, [...(names.get(row.kc_id) ?? []), row.topics.name]);
  }
  return names;
}

/** The texts of the chapters that teach these KCs. */
async function loadChapterTexts(
  supabase: Supabase,
  courseId: string,
  kcIds: string[],
): Promise<string[]> {
  const { data, error } = await supabase
    .from("chapter_kcs")
    .select("chapter_id, chapters!inner(text, status, created_at)")
    .eq("course_id", courseId)
    .in("kc_id", kcIds)
    .in("chapters.status", WRITTEN);
  if (error) failed("Loading the chapters", error);
  const chapters = new Map(data.map((row) => [row.chapter_id, row.chapters]));
  return [...chapters.values()]
    .toSorted((a, b) => a.created_at.localeCompare(b.created_at))
    .map((chapter) => chapter.text);
}

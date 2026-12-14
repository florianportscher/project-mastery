// @vitest-environment node
import { beforeEach, describe, expect, test, vi } from "vitest";
import { useMockModels } from "@/lib/ai/testing";
import { silenceLogs } from "@/lib/log-testing";
import type { Supabase } from "@/lib/supabase/types";
import {
  CHAPTER,
  chapterModels,
  COURSE,
  createChapterDb,
  KC,
  WRITTEN,
  type ChapterCalls,
} from "@/features/chapters/workflows/chapter-testing";

/** Saving the graph with its version, and Compare with the `graph` call. */

vi.mock("server-only", () => ({}));

const { compareGraph, getGraph, saveGraph } = await import("./graph");

const KC2 = "cccccccc-0000-4000-8000-000000000002";

let db = createChapterDb();
const client = () => db as unknown as Supabase;

function useModels(calls: ChapterCalls) {
  const { model, seen } = chapterModels(calls);
  useMockModels({ tutoring: model });
  return seen;
}

beforeEach(() => {
  db = createChapterDb();
  db.tables.chapters[0]!.status = "checked";
  db.tables.chapters[0]!.text = WRITTEN;
  db.tables.kcs.push({
    id: KC2,
    course_id: COURSE,
    name: "Null hypothesis",
    description: "What H0 claims.",
    origin: "content",
    position: 1,
    retired_at: null,
  });
  db.tables.chapter_kcs.push({
    chapter_id: CHAPTER,
    course_id: COURSE,
    kc_id: KC2,
    position: 1,
  });
  silenceLogs("warn");
});

const edit = {
  boxes: [KC, KC2].map((kcId) => ({ kcId, x: 0, y: 0, groupId: null })),
  groups: [],
  arrows: [{ id: "a1", from: KC2, to: KC, text: "is the p-value of" }],
};

describe("saveGraph", () => {
  test("the chapter's KCs lie loose until placed, and an older save is refused", async () => {
    expect((await getGraph(client(), COURSE)).loose).toEqual([KC, KC2]);
    expect(await saveGraph(client(), COURSE, 0, edit)).toMatchObject({
      saved: true,
      version: 1,
    });

    const old = await saveGraph(client(), COURSE, 0, { ...edit, arrows: [] });
    expect(old).toMatchObject({ saved: false, graph: { version: 1 } });
    expect(db.tables.graphs[0]).toMatchObject({
      version: 1,
      arrows: [{ id: "a1" }],
    });
  });
});

describe("compareGraph", () => {
  test("marks the wrong arrow with its reason and drops unknown ids", async () => {
    await saveGraph(client(), COURSE, 0, edit);
    const seen = useModels({
      graph: {
        wrong: [{ arrow: "A1", reason: "The other way round." }],
        missing: [{ from: "B1", to: "B9", text: "Unknown box." }],
      },
    });

    const { outcome, graph } = await compareGraph(client(), COURSE, 1);

    expect(outcome).toBe("compared");
    expect(graph).toMatchObject({
      version: 2,
      canCompare: false,
      wrong: [{ arrowId: "a1", reason: "The other way round." }],
      missing: [],
    });
    const prompt = JSON.stringify(seen[0]?.prompt);
    expect(prompt).toContain("A1: B1 → B2: is the p-value of");
    expect(db.tables.ai_usage).toHaveLength(1);
    expect((await compareGraph(client(), COURSE, 2)).outcome).toBe(
      "nothing-new",
    );
  });

  test("a failed call leaves the graph as it was", async () => {
    await saveGraph(client(), COURSE, 0, edit);
    useModels({ graph: "not an answer" });

    expect((await compareGraph(client(), COURSE, 1)).outcome).toBe("failed");
    expect(db.tables.graphs[0]).toMatchObject({ version: 1, comparison: null });
  });
});

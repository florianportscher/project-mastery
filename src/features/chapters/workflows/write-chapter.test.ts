// @vitest-environment node
import { beforeEach, describe, expect, test, vi } from "vitest";
import { useMockModels } from "@/lib/ai/testing";
import { silenceLogs } from "@/lib/log-testing";
import { markAdminClient, type Supabase } from "@/lib/supabase/types";
import {
  CHAPTER,
  chapterModels,
  createChapterDb,
  MATERIAL,
  STUDENT,
  WRITTEN,
  type ChapterCalls,
} from "./chapter-testing";

/**
 * Writing a chapter in-process on the admin client's tables, with a mock
 * `tutoring` model: written, checked once, fixed once.
 */

vi.mock("server-only", () => ({}));

let db = createChapterDb();
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => markAdminClient(db as unknown as Supabase),
}));

const { writeChapter } = await import("./write-chapter");

const chapter = () => db.tables.chapters[0]!;
const stored = (text: string) => text.replaceAll("](M1#", `](${MATERIAL}#`);

/** Mocks the three calls; the calls made, in order, with their prompts. */
function useChapterModels(calls: ChapterCalls) {
  const { model, seen } = chapterModels(calls);
  useMockModels({ tutoring: model });
  return seen;
}

const prompt = (call: { prompt: unknown } | undefined) =>
  JSON.stringify(call?.prompt);

beforeEach(() => {
  db = createChapterDb();
  silenceLogs("error", "warn");
});

describe("writeChapter", () => {
  test("with nothing to fix, it is checked against the cited page's image and the fix is skipped", async () => {
    const seen = useChapterModels({
      check: [{ paragraph: 1, verdict: "right", correction: null }],
    });
    await writeChapter(CHAPTER);

    expect(chapter()).toMatchObject({
      status: "checked",
      text: stored(WRITTEN),
      previous_text: null,
    });
    expect(seen.map((s) => s.call)).toEqual(["chapter", "check"]);
    expect(prompt(seen[0])).toContain("M1#12/1: A curve");
    expect(prompt(seen[0])).toContain("Exercise: test a coin.");
    expect(prompt(seen[1])).toContain('"mediaType":"image/png"');
    expect(db.tables.ai_usage).toHaveLength(2);
  });

  test("a wrong claim is fixed in its paragraph only, and the text before is kept", async () => {
    const seen = useChapterModels({
      check: [{ paragraph: 1, verdict: "wrong", correction: "8 times." }],
      fix: [
        { number: 1, text: "A coin shows heads 8 times ([p. 12](M1#12))." },
      ],
    });
    await writeChapter(CHAPTER);

    expect(chapter()).toMatchObject({
      status: "checked",
      version: 1,
      previous_text: stored(WRITTEN),
      text: stored(WRITTEN.replace("9 times", "8 times")),
    });
    expect(prompt(seen[2])).toContain(
      "Paragraph 1 (calculation): Something. Right: 8 times.",
    );
  });

  test("a form failure alone is fixed too", async () => {
    const seen = useChapterModels({
      chapter: WRITTEN.replace("M1#12)", "M1#99)"),
    });
    await writeChapter(CHAPTER);

    expect(seen.map((s) => s.call)).toEqual(["chapter", "check", "fix"]);
    expect(prompt(seen[2])).toContain(
      "It links M1#99, a page that was not given.",
    );
  });

  test("a failed check leaves the chapter readable as unchecked", async () => {
    useChapterModels({ check: new Error("The provider failed.") });
    await writeChapter(CHAPTER);

    expect(chapter()).toMatchObject({
      status: "unchecked",
      text: stored(WRITTEN),
    });
  });

  test("a reached Daily limit writes nothing and fails the chapter", async () => {
    vi.stubEnv("AI_DAILY_LIMIT_USD", "1");
    db.tables.ai_usage.push({
      owner: STUDENT,
      cost_usd: 5,
      created_at: new Date().toISOString(),
    });
    const seen = useChapterModels({});
    await writeChapter(CHAPTER);

    expect(chapter()).toMatchObject({ status: "failed", text: "" });
    expect(seen).toEqual([]);
  });
});

// @vitest-environment node
import { beforeEach, describe, expect, test, vi } from "vitest";
import { mockTextModel, useMockModels } from "@/lib/ai/testing";
import { silenceLogs } from "@/lib/log-testing";
import { markAdminClient, type Supabase } from "@/lib/supabase/types";
import {
  CHAPTER,
  chapterModels,
  createChapterDb,
  MATERIAL,
  WRITTEN,
  type ChapterCalls,
} from "@/features/chapters/workflows/chapter-testing";

/** Asking, Shorter and More detail, and Undo on a written chapter. */

vi.mock("server-only", () => ({}));
const start = vi.fn();
vi.mock("workflow/api", () => ({ start }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => client() }));

const { askChapter, rewriteChapter, undoChapter } = await import("./improve");
const { writeChapterText } =
  await import("@/features/chapters/workflows/chapter-steps");

const stored = (text: string) => text.replaceAll("](M1#", `](${MATERIAL}#`);

let db = createChapterDb();
const client = () => markAdminClient(db as unknown as Supabase);
const chapter = () => db.tables.chapters[0]!;

function useModels(calls: ChapterCalls) {
  const { model, seen } = chapterModels(calls);
  useMockModels({ tutoring: model });
  return seen;
}

beforeEach(() => {
  db = createChapterDb();
  Object.assign(chapter(), { status: "checked", text: stored(WRITTEN) });
  start.mockReset();
  silenceLogs("error", "warn");
});

const why = { question: "Why?", passage: "heads 9 times" };

describe("askChapter", () => {
  test("a reply alone changes no text", async () => {
    const seen = useModels({ ask: { reply: "See M1#12.", paragraphs: [] } });
    expect(await askChapter(client(), CHAPTER, why)).toBe("answered");

    expect(chapter()).toMatchObject({
      question: "Why?",
      reply: "See M1#12.",
      text: stored(WRITTEN),
      previous_text: null,
      version: 0,
    });
    const prompt = JSON.stringify(seen[0]?.prompt);
    expect(prompt).toContain("[1] A coin shows heads 9 times ([p. 12](M1#12))");
    expect(prompt).toContain("heads 9 times");
    expect(db.tables.ai_usage).toHaveLength(1);
  });

  test("only the returned paragraph changes, and the text before stays", async () => {
    useModels({
      ask: {
        reply: "It was unclear.",
        paragraphs: [{ number: 1, text: "Nine of ten ([p. 12](M1#12))." }],
      },
    });
    await askChapter(client(), CHAPTER, why);

    const [, ...rest] = WRITTEN.split("\n\n");
    expect(chapter()).toMatchObject({
      text: stored(["Nine of ten ([p. 12](M1#12)).", ...rest].join("\n\n")),
      previous_text: stored(WRITTEN),
      version: 1,
    });
  });

  test("a chapter still being written is not asked about", async () => {
    chapter().status = "writing";
    const seen = useModels({});
    expect(await askChapter(client(), CHAPTER, why)).toBe("busy");
    expect(seen).toEqual([]);
  });

  test("a call without a valid answer stores nothing", async () => {
    useMockModels({ tutoring: mockTextModel("No JSON.") });
    expect(await askChapter(client(), CHAPTER, why)).toBe("failed");
    expect(chapter()).not.toHaveProperty("reply");
    expect(chapter().version).toBe(0);
  });
});

describe("undoChapter", () => {
  test("swaps the text with the one before", async () => {
    Object.assign(chapter(), { previous_text: "Old.", version: 3 });
    expect(await undoChapter(client(), CHAPTER)).toBe(true);
    expect(chapter()).toMatchObject({
      text: "Old.",
      previous_text: stored(WRITTEN),
      version: 4,
      status: "checked",
    });
  });

  test("without a text before, there is nothing to undo", async () => {
    expect(await undoChapter(client(), CHAPTER)).toBe(false);
  });
});

describe("rewriteChapter", () => {
  test("writes the whole chapter again and keeps the text before", async () => {
    expect(await rewriteChapter(client(), CHAPTER, "shorter")).toBe(true);
    expect(chapter()).toMatchObject({
      text: "",
      previous_text: stored(WRITTEN),
      status: "writing",
      version: 1,
    });
    expect(start).toHaveBeenCalledWith(expect.anything(), [CHAPTER, "shorter"]);
  });

  test("the workflow gets the earlier version and the wish", async () => {
    await rewriteChapter(client(), CHAPTER, "longer");
    const seen = useModels({});
    await writeChapterText(CHAPTER, "longer");

    const prompt = JSON.stringify(seen[0]?.prompt);
    expect(prompt).toContain("Your earlier version of the chapter");
    expect(prompt).toContain("A coin shows heads 9 times ([p. 12](M1#12))");
    expect(prompt).toContain("asks for more detail");
  });
});

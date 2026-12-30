// @vitest-environment node
import { readFile } from "node:fs/promises";
import path from "node:path";
import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  BUCKET,
  COURSE,
  createParseDb,
  fixture,
  MATERIAL,
  pageModel,
  seedMaterial as seedMaterialIn,
  sentImages,
  storedChunks,
  STORAGE_PATH,
  STUDENT,
  unit,
  useMockModels,
} from "@/features/ingestion/workflows/parse-testing";
import { silenceLogs } from "@/lib/log-testing";
import { markAdminClient, type Supabase } from "@/lib/supabase/types";

vi.mock("server-only", () => ({}));

let db = createParseDb();
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => markAdminClient(db as unknown as Supabase),
}));

const { parseMaterial } = await import("./parse-material");

const seedMaterial = (mediaType: string, body: Uint8Array) =>
  seedMaterialIn(db, mediaType, body);

beforeEach(() => {
  db = createParseDb();
  silenceLogs("error", "warn");
});

type Prompt = Array<{ role: string; content: Array<{ text?: string }> }>;

/** The text parts each batch call sent, in order. */
const sentTexts = (prompts: unknown[]) =>
  prompts.map((prompt) =>
    (prompt as Prompt)
      .filter((message) => message.role === "user")
      .flatMap((message) => message.content)
      .flatMap((part) => (typeof part.text === "string" ? [part.text] : [])),
  );

const storedPages = () =>
  db.tables.material_pages
    .toSorted((a, b) => Number(a.page_number) - Number(b.page_number))
    .map((page) => [
      page.page_number,
      page.skipped ?? null,
      (page.units as Array<{ markdown: string }>).map((u) => u.markdown),
    ]);

describe("parsing a PDF Material", () => {
  test("reads its pages in one batch call with each page's number, image and text layer, and stores the units on the pages they start", async () => {
    seedMaterial("application/pdf", await fixture("two-page-lecture.pdf"));
    const { model, prompts } = pageModel([
      {
        units: [
          unit({ markdown: "**Grenzwert.** $\\lim a_n = a$ ...", pageTo: 2 }),
          unit({ label: "admin", markdown: "Nicht prüfungsrelevant." }),
          unit({
            label: "exercise",
            markdown: "Zeige $1/n \\to 0$.",
            pageFrom: 2,
            pageTo: 2,
          }),
        ],
      },
    ]);
    useMockModels({ ingest: model });

    await parseMaterial(MATERIAL);

    expect(sentImages(prompts)).toEqual([["image/jpeg", "image/jpeg"]]);
    expect(sentTexts(prompts)).toEqual([
      [
        "Material: Lecture 1",
        "Page 1",
        expect.stringContaining("Definition: limit"),
        "Page 2",
        expect.stringContaining("Example: 1/n to 0"),
      ],
    ]);
    expect(storedPages()).toEqual([
      [
        1,
        null,
        ["**Grenzwert.** $\\lim a_n = a$ ...", "Nicht prüfungsrelevant."],
      ],
      [2, null, ["Zeige $1/n \\to 0$."]],
    ]);
    expect(storedChunks(db)).toEqual([
      {
        position: 0,
        page_from: 1,
        page_to: 2,
        label: "content",
        markdown: "**Grenzwert.** $\\lim a_n = a$ ...",
      },
      expect.objectContaining({ position: 1, label: "admin", page_from: 1 }),
      expect.objectContaining({ position: 2, label: "exercise", page_from: 2 }),
    ]);
    expect(db.tables.chunks[0]).toMatchObject({
      owner: STUDENT,
      course_id: COURSE,
      material_id: MATERIAL,
    });
    expect(db.tables.materials[0]).toMatchObject({
      parse_status: "parsed",
      pages_total: 2,
      pages_done: 2,
    });
    expect(db.tables.ai_usage).toEqual([
      expect.objectContaining({
        owner: STUDENT,
        task: "ingest",
        model_id: "meta/muse-ember-1.1",
        input_tokens: 1000,
        output_tokens: 200,
      }),
    ]);
    expect(db.files.paths(BUCKET)).toEqual([STORAGE_PATH]);
    const run = {
      owner: STUDENT,
      course_id: COURSE,
      run_kind: "parse",
      run_id: MATERIAL,
    };
    expect(db.tables.ai_usage).toEqual([
      expect.objectContaining({ ...run, finished_at: expect.any(String) }),
    ]);
    expect(db.tables.events).toEqual([
      expect.objectContaining({ ...run, type: "parse_started" }),
      expect.objectContaining({ ...run, type: "pages_read" }),
      expect.objectContaining({ ...run, type: "parse_finished" }),
    ]);
  });

  test("stores each read page's pictures, dropping a box that is empty or outside the page", async () => {
    seedMaterial("application/pdf", await fixture("two-page-lecture.pdf"));
    const box = { left: 100, top: 200, right: 600, bottom: 500 };
    const { model } = pageModel([
      {
        units: [unit({ markdown: "One.", pageTo: 2 })],
        pictures: [
          { pageNumber: 1, description: "A parabola", box },
          {
            pageNumber: 1,
            description: "Empty",
            box: { ...box, right: box.left },
          },
          {
            pageNumber: 1,
            description: "Outside",
            box: { ...box, bottom: 1200 },
          },
        ],
      },
    ]);
    useMockModels({ ingest: model });

    await parseMaterial(MATERIAL);

    const pictures = db.tables.material_pages
      .toSorted((a, b) => Number(a.page_number) - Number(b.page_number))
      .map((page) => page.pictures);
    expect(pictures).toEqual([[{ description: "A parabola", box }], []]);
  });

  test("reads 7 pages in batches of 5 and 2, gives the second the first's last unit, and joins a unit across the batch edge", async () => {
    seedMaterial("application/pdf", await fixture("seven-page-script.pdf"));
    const { model, prompts } = pageModel([
      {
        units: [
          unit({ label: "heading", markdown: "1 Vectors", style: "title" }),
          unit({
            markdown: "A vector space is",
            pageTo: 5,
            continuesOnNextBatch: true,
          }),
        ],
      },
      {
        units: [
          unit({
            markdown: "a set with addition.",
            pageFrom: 6,
            pageTo: 6,
            continuesFromPreviousBatch: true,
          }),
          unit({
            label: "exercise",
            markdown: "Show it.",
            pageFrom: 7,
            pageTo: 7,
          }),
        ],
      },
    ]);
    useMockModels({ ingest: model });

    await parseMaterial(MATERIAL);

    expect(sentImages(prompts).map((images) => images.length)).toEqual([5, 2]);
    expect(sentTexts(prompts)[1]![1]).toContain("A vector space is");
    expect(storedChunks(db)).toEqual([
      {
        position: 0,
        page_from: 1,
        page_to: 6,
        label: "content",
        markdown: "**1 Vectors**\n\nA vector space is\n\na set with addition.",
      },
      {
        position: 1,
        page_from: 7,
        page_to: 7,
        label: "exercise",
        markdown: "Show it.",
      },
    ]);
    expect(db.tables.materials[0]).toMatchObject({
      parse_status: "parsed",
      pages_done: 7,
    });
  });

  test("reads a page no unit covers again alone, and stores it uncovered when still none does", async () => {
    seedMaterial("application/pdf", await fixture("seven-page-script.pdf"));
    const { model, prompts } = pageModel([
      // Pages 3 and 6 are left without a unit.
      {
        units: [
          unit({ markdown: "One.", pageTo: 2 }),
          unit({ markdown: "Four.", pageFrom: 4, pageTo: 5 }),
        ],
      },
      // Page 3 alone, now read.
      { units: [unit({ markdown: "Three.", pageFrom: 3, pageTo: 3 })] },
      { units: [unit({ markdown: "Seven.", pageFrom: 7, pageTo: 7 })] },
      // Page 6 alone, still without a unit.
      { units: [] },
    ]);
    useMockModels({ ingest: model });

    await parseMaterial(MATERIAL);

    expect(sentImages(prompts).map((images) => images.length)).toEqual([
      5, 1, 2, 1,
    ]);
    expect(storedPages()).toEqual([
      [1, null, ["One."]],
      [2, null, []],
      [3, null, ["Three."]],
      [4, null, ["Four."]],
      [5, null, []],
      [6, "uncovered", []],
      [7, null, ["Seven."]],
    ]);
    expect(db.tables.materials[0]).toMatchObject({ parse_status: "parsed" });
  });

  test("stores a page the answer skips as titles, without reading it again", async () => {
    seedMaterial("application/pdf", await fixture("seven-page-script.pdf"));
    const { model, prompts } = pageModel([
      {
        units: [unit({ markdown: "Two.", pageFrom: 2, pageTo: 5 })],
        skippedPages: [{ pageNumber: 1, reason: "nothing_to_learn" }],
      },
      { units: [unit({ markdown: "Six.", pageFrom: 6, pageTo: 7 })] },
    ]);
    useMockModels({ ingest: model });

    await parseMaterial(MATERIAL);

    expect(prompts).toHaveLength(2);
    expect(storedPages()[0]).toEqual([1, "titles", []]);
  });

  test("skips a slide overlay and a blank page without a call", async () => {
    seedMaterial("application/pdf", await fixture("slides-with-blank.pdf"));
    const { model, prompts } = pageModel([
      { units: [unit({ markdown: "Vectors add up.", pageFrom: 2 })] },
    ]);
    useMockModels({ ingest: model });

    await parseMaterial(MATERIAL);

    expect(sentImages(prompts)).toEqual([["image/jpeg"]]);
    expect(storedPages()).toEqual([
      [1, "overlay", []],
      [2, null, ["Vectors add up."]],
      [3, "blank", []],
    ]);
    expect(db.tables.materials[0]).toMatchObject({
      parse_status: "parsed",
      pages_total: 3,
      pages_done: 3,
    });
  });
});

describe("headings, language and notes", () => {
  test("each chunk follows its heading, and the Material takes the page read's language and notes", async () => {
    seedMaterial("application/pdf", await fixture("two-page-lecture.pdf"));
    const { model, prompts } = pageModel([
      {
        language: "German",
        notes: "Vectors are rows.",
        units: [
          unit({ markdown: "Organisation.", label: "admin" }),
          unit({ label: "heading", markdown: "4 Vector Spaces" }),
          unit({ markdown: "Intro to vector spaces." }),
          unit({ label: "heading", markdown: "4.1 Subspaces", pageFrom: 2 }),
          unit({ markdown: "A subspace is closed.", pageFrom: 2, pageTo: 2 }),
        ],
      },
    ]);
    useMockModels({ ingest: model });

    await parseMaterial(MATERIAL);

    expect(prompts).toHaveLength(1);
    expect(
      db.tables.chunks.map((c) => [c.heading, c.label, c.markdown]),
    ).toEqual([
      [null, "admin", "Organisation."],
      [
        "4 Vector Spaces",
        "content",
        "**4 Vector Spaces**\n\nIntro to vector spaces.",
      ],
      [
        "4.1 Subspaces",
        "content",
        "**4.1 Subspaces**\n\nA subspace is closed.",
      ],
    ]);
    expect(db.tables.materials[0]).toMatchObject({
      parse_status: "parsed",
      language: "German",
      notes: "Vectors are rows.",
    });
  });
});

describe("parsing an image Material", () => {
  test("parses the uploaded image as its one page, without rendering or a text layer", async () => {
    const png = await readFile(
      path.join(import.meta.dirname, "test-files", "whiteboard.png"),
    );
    seedMaterial("image/png", png);
    const { model, prompts } = pageModel([
      { units: [unit({ markdown: "$x^2$" })] },
    ]);
    useMockModels({ ingest: model });

    await parseMaterial(MATERIAL);

    expect(db.tables.materials[0]).toMatchObject({
      parse_status: "parsed",
      pages_total: 1,
      pages_done: 1,
    });
    expect(db.tables.chunks).toEqual([
      expect.objectContaining({ page_from: 1, page_to: 1, markdown: "$x^2$" }),
    ]);
    expect(sentImages(prompts)).toEqual([["image/png"]]);
    expect(sentTexts(prompts)).toEqual([["Material: Lecture 1", "Page 1"]]);
  });
});

describe("the Daily limit", () => {
  test("is checked before each batch call, and a reached limit fails the parse with that reason", async () => {
    vi.stubEnv("AI_DAILY_LIMIT_USD", "1");
    db.tables.ai_usage.push({
      owner: STUDENT,
      task: "other",
      cost_usd: 5,
      created_at: new Date().toISOString(),
    });
    seedMaterial("application/pdf", await fixture("two-page-lecture.pdf"));
    const { model, prompts } = pageModel([]);
    useMockModels({ ingest: model });

    await parseMaterial(MATERIAL);

    expect(db.tables.events.at(-1)).toMatchObject({
      type: "parse_failed",
      data: { reason: "Daily limit reached" },
    });
    expect(prompts).toHaveLength(0);
    expect(db.tables.materials[0]).toMatchObject({
      parse_status: "failed",
      parse_failure: "Daily limit reached",
    });
    expect(db.tables.material_pages).toEqual([]);
  });
});

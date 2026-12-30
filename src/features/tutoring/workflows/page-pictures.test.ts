// @vitest-environment node
import { readFile } from "node:fs/promises";
import path from "node:path";
import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  beginTopic,
  COURSE,
  createTutoringDb,
  EXAM,
  handIn,
  seedPlan,
  seedPrepared,
  SESSION,
  STUDENT,
  useAnswers,
} from "@/features/tutoring/workflows/tutoring-testing";
import { silenceLogs } from "@/lib/log-testing";
import { markAdminClient, type Supabase } from "@/lib/supabase/types";

vi.mock("server-only", () => ({}));
let db = createTutoringDb();
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => markAdminClient(db as unknown as Supabase),
}));
const runPython = vi.hoisted(() => vi.fn());
vi.mock("@/lib/python/run-python", () => ({
  runPython,
  PYTHON_LIMIT_MS: 50_000,
}));

const { learnTopic } = await import("./learn-topic");

const TASK = "=== TASK ===\nCompute the mean of 1 and 3.\n=== SOURCE ===\nnone";
const SOLVED =
  "=== FLAW ===\nnone\n=== RESULT ===\n2\n=== SOLUTION ===\nAdd and halve.";

beforeEach(() => {
  db = createTutoringDb();
  seedPrepared(db);
  runPython.mockReset().mockResolvedValue({ ok: true, text: "PYTHON SAYS 2" });
  silenceLogs("error", "warn");
});

describe("a task with a figure", () => {
  const FIGURE = { materialId: EXAM, document: "Exam 2025", page: 1 };
  const WITH_FIGURE = `${TASK.replace("Compute", "From the figure, compute")}
=== FIGURE ===
Exam 2025 p. 1`;

  /** The exam's one page holds a figure, and the old exam is open. */
  beforeEach(async () => {
    seedPlan(db, []);
    const storagePath = `${STUDENT}/${COURSE}/${EXAM}`;
    Object.assign(
      db.tables.materials.find(({ id }) => id === EXAM)!,
      {
        media_type: "application/pdf",
        storage_path: storagePath,
      },
    );
    db.files.seed("course-files", storagePath, {
      body: await readFile(
        path.join(
          import.meta.dirname,
          "../../ingestion/workflows/test-files/exercise-sheet.pdf",
        ),
      ),
      contentType: "application/pdf",
    });
    db.tables.material_pages.push({
      id: "page-1",
      owner: STUDENT,
      material_id: EXAM,
      page_number: 1,
      pictures: [
        {
          description: "A graph",
          box: { left: 1, top: 1, right: 900, bottom: 500 },
        },
      ],
    });
  });
  const pictures = (prompt: string) =>
    prompt.match(/"mediaType":"image\/jpeg"/g)?.length ?? 0;

  test("is chosen, solved and checked with the picture of its page", async () => {
    beginTopic(db, "try");
    const sent = useAnswers({ try_task: [WITH_FIGURE], solve: [SOLVED] });

    await learnTopic(SESSION, 1, { kind: "task" });

    expect(sent.try_task[0]).toContain(
      "A page of the exercises with a figure: Exam 2025 p. 1",
    );
    expect(sent.solve[0]).toContain(
      "The student sees only the figures of this page, under the task: Exam 2025 p. 1",
    );
    expect(pictures(sent.try_task[0]!)).toBe(1);
    expect(pictures(sent.solve[0]!)).toBe(1);
    expect(db.tables.tasks[0]).toMatchObject({ figures: [FIGURE] });
  });

  test("gets one picture in each step of a call that uses tools", async () => {
    beginTopic(db, "try");
    const sent = useAnswers({
      try_task: [WITH_FIGURE],
      solve: [{ tool: "python", input: { code: "print(2)" } }, SOLVED],
    });

    await learnTopic(SESSION, 1, { kind: "task" });

    expect(sent.solve.map(pictures)).toEqual([1, 1]);
  });

  test("is checked with the same picture", async () => {
    beginTopic(db, "try");
    handIn(db, "4");
    Object.assign(db.tables.tasks[0]!, { figures: [FIGURE] });
    const sent = useAnswers({
      check_answer: [
        "=== VERDICT ===\nverdict: correct\n=== TO THE STUDENT ===\nRight.",
      ],
    });

    await learnTopic(SESSION, 1, { kind: "answer" });

    expect(pictures(sent.check_answer[0]!)).toBe(1);
  });

  test("never shows a page that prints a solution, which the solver still gets", async () => {
    beginTopic(db, "try");
    db.tables.chunks.push({
      id: "solved",
      owner: STUDENT,
      course_id: COURSE,
      material_id: EXAM,
      position: 1,
      page_from: 1,
      page_to: 1,
      heading: null,
      label: "solution",
      markdown: "It is 2.",
    });
    const sent = useAnswers({
      // It names the page all the same, and is asked for another task.
      try_task: [WITH_FIGURE, TASK],
      solve: [SOLVED],
    });

    await learnTopic(SESSION, 1, { kind: "task" });

    expect(pictures(sent.try_task[0]!)).toBe(0);
    expect(sent.try_task[1]).toContain("can't be shown to the student");
    expect(sent.solve[0]).toContain(
      "A page with a printed solution: Exam 2025 p. 1",
    );
    expect(db.tables.tasks).toEqual([
      expect.objectContaining({
        text: "Compute the mean of 1 and 3.",
        figures: [],
      }),
    ]);
  });

  test("is not shown from a page the preparation marks as solved", async () => {
    const file = db.tables.course_files.find(
      ({ name }) => name === "outline.json",
    )!;
    const outline = JSON.parse(String(file.content)) as {
      entries: Array<{ document: string }>;
    };
    const exam = outline.entries.find(({ document }) => document === "D2")!;
    // Its pieces carry no such label.
    outline.entries.push({
      ...exam,
      ...{ id: "S9", type: "section", kind: "solution" },
    });
    file.content = JSON.stringify(outline);
    beginTopic(db, "try");
    const sent = useAnswers({ try_task: [TASK], solve: [SOLVED] });

    await learnTopic(SESSION, 1, { kind: "task" });

    expect(pictures(sent.try_task[0]!)).toBe(0);
    expect(sent.solve[0]).toContain("A page with a printed solution");
  });

  test("goes on by the text when the page cannot be drawn", async () => {
    beginTopic(db, "try");
    Object.assign(
      db.tables.materials.find(({ id }) => id === EXAM)!,
      {
        storage_path: "gone",
      },
    );
    const sent = useAnswers({ try_task: [TASK], solve: [SOLVED] });

    await learnTopic(SESSION, 1, { kind: "task" });

    expect(sent.try_task[0]).toContain("Its picture could not be loaded");
    expect(db.tables.tasks).toHaveLength(1);
  });

  test("is not sent from an exam that is kept for the end", async () => {
    db.tables.course_files = db.tables.course_files.filter(
      ({ name }) => name !== "plan.json",
    );
    seedPlan(db, [EXAM]);
    beginTopic(db, "try");
    const sent = useAnswers({ try_task: [TASK], solve: [SOLVED] });

    await learnTopic(SESSION, 1, { kind: "task" });

    expect(pictures(sent.try_task[0]!) + pictures(sent.solve[0]!)).toBe(0);
    expect(sent.try_task[0]! + sent.solve[0]!).not.toContain("Exam 2025");
  });
});

// @vitest-environment node
import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  beginTopic,
  changeFile,
  createTutoringDb,
  fileOf,
  seedPlan,
  seedPrepared,
  SESSION,
  useAnswers,
} from "@/features/tutoring/workflows/tutoring-testing";
import { silenceLogs } from "@/lib/log-testing";
import { markAdminClient, type Supabase } from "@/lib/supabase/types";

vi.mock("server-only", () => ({}));
let db = createTutoringDb();
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => markAdminClient(db as unknown as Supabase),
}));

const { learnTopic } = await import("./learn-topic");

const session = () => db.tables.sessions[0]!;
const begin = (step: string) => beginTopic(db, step);

const TASK = "=== TASK ===\nCompute the mean of 1 and 3.\n=== SOURCE ===\nnone";
const SOLVED =
  "=== FLAW ===\nnone\n=== RESULT ===\n2\n=== SOLUTION ===\nAdd and halve.";
const CHAPTER = "# The mean\n\nEach gets 2.";
const chapterAnswers = () => ({
  chapter_sources: ["=== USE ===\nD1.1 | core | the definition"],
  chapter_plan: ["=== PARTS ===\npart: How many each?"],
  chapter_write: [`=== CHAPTER ===\n${CHAPTER}`],
  chapter_reader: ["=== PROBLEMS ===\nnone\n=== CUT ===\nnone"],
});

beforeEach(() => {
  db = createTutoringDb();
  seedPrepared(db);
  seedPlan(db, ["P2"]);
  silenceLogs("error", "warn");
});

describe("the passages of the chapter", () => {
  const CHOICE =
    "=== USE ===\nD1.1 | core | the definition\n=== MISSING ===\n- why halve?";
  const firstTask = {
    try_task: [TASK],
    solve: [SOLVED],
    chapter_sources: [CHOICE],
  };
  /** The Student goes on to the chapter, in the next turn. */
  const goToChapter = () =>
    Object.assign(session(), { step: "chapter", turn: 2, working: true });

  test("are chosen while the Student gets the first task", async () => {
    begin("try");
    const before = useAnswers(firstTask);
    await learnTopic(SESSION, 1, { kind: "task" });
    expect(before.chapter_sources).toHaveLength(1);
    expect(session()).toMatchObject({ working: false, failure: null });

    goToChapter();
    const sent = useAnswers(chapterAnswers());
    await learnTopic(SESSION, 2, { kind: "chapter" });

    expect(sent.chapter_sources).toEqual([]);
    expect(sent.chapter_plan[0]).toContain("why halve?");
    expect(fileOf(db, "chapters/t1.md")).toBe(CHAPTER);
  });

  test("are chosen again when an exam was kept for the end since", async () => {
    changeFile(db, "plan.json", { keptParts: [] });
    begin("try");
    useAnswers(firstTask);
    await learnTopic(SESSION, 1, { kind: "task" });
    changeFile(db, "plan.json", { keptParts: ["P2"] });

    goToChapter();
    const sent = useAnswers(chapterAnswers());
    await learnTopic(SESSION, 2, { kind: "chapter" });

    expect(sent.chapter_sources).toHaveLength(1);
    expect(sent.chapter_sources[0]).not.toContain("Problem 1");
  });

  test("are chosen again when an exam was released and kept once more meanwhile", async () => {
    begin("try");
    const keep = (keptParts: string[], keptSince: string | null) =>
      changeFile(db, "plan.json", { keptParts, keptSince });
    useAnswers({
      ...firstTask,
      chapter_sources: () => {
        keep([], null);
        return CHOICE.replace("why halve?", "what Problem 1 asks");
      },
    });
    await learnTopic(SESSION, 1, { kind: "task" });
    keep(["P2"], "2027-02-01T00:00:00Z");

    goToChapter();
    const sent = useAnswers(chapterAnswers());
    await learnTopic(SESSION, 2, { kind: "chapter" });

    expect(sent.chapter_sources).toHaveLength(1);
    expect(sent.chapter_plan[0]).not.toContain("Problem 1");
  });

  test("are chosen by the chapter's own turn when it failed before", async () => {
    begin("try");
    useAnswers({
      try_task: [TASK],
      solve: [SOLVED],
      chapter_sources: [new Error("down"), new Error("down")],
    });
    await learnTopic(SESSION, 1, { kind: "task" });
    expect(session()).toMatchObject({ working: false, failure: null });
    expect(db.tables.tasks).toHaveLength(1);

    goToChapter();
    const sent = useAnswers(chapterAnswers());
    await learnTopic(SESSION, 2, { kind: "chapter" });

    expect(sent.chapter_sources).toHaveLength(1);
    expect(fileOf(db, "chapters/t1.md")).toBe(CHAPTER);
  });

  test("are not chosen when a later task is looked for", async () => {
    begin("practise");
    const sent = useAnswers({
      next_task: [TASK],
      solve: [SOLVED],
      chapter_sources: [CHOICE],
    });

    await learnTopic(SESSION, 1, { kind: "task" });

    expect(sent.chapter_sources).toEqual([]);
  });
});

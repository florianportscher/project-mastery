// @vitest-environment node
import { beforeEach, expect, test, vi } from "vitest";
import {
  closedPages,
  closedParts,
  openDocuments,
} from "@/features/tutoring/domain/course-map";
import { isWithheld, planSchema } from "@/features/tutoring/domain/plan";
import {
  addLectureAndSolutions,
  giveAnswers,
  lateFiles,
  MEAN,
  NEW,
  usual,
  VARIANCE,
} from "@/features/tutoring/workflows/preparation-testing";
import {
  COURSE,
  createTutoringDb,
  EXAM,
  fileOf,
  handIn,
  SCRIPT,
  seedPlan,
} from "@/features/tutoring/workflows/tutoring-testing";
import { silenceLogs } from "@/lib/log-testing";
import { markAdminClient, type Supabase } from "@/lib/supabase/types";

/** An exam kept for the end stays closed, whatever becomes of the files. */

vi.mock("server-only", () => ({}));
let db = createTutoringDb();
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => markAdminClient(db as unknown as Supabase),
}));

const { changeTopics, prepareCourse } = await import("./prepare-course");

const course = lateFiles(() => db);
const { map, remove, upload } = course;
const prepare = () => course.run((attempt) => prepareCourse(COURSE, attempt));

const PROBLEM =
  "Problem 1. A factory fills bottles with a mean of one litre and the inspector draws a sample of forty bottles to decide whether the machine must be stopped today.";
const OTHER_PROBLEM =
  "Another problem about dice and the probability that three of them show six at once in a game played by four friends every evening.";

const open = () =>
  openDocuments(map(), kept())
    .map(({ name }) => name)
    .toSorted();
const kept = () =>
  planSchema.parse(JSON.parse(fileOf(db, "plan.json")!)).keptParts;
const closed = () =>
  closedParts(map(), kept())
    .map(({ title }) => title)
    .toSorted();
/** Prepares the Course, and keeps the exam with this title. */
async function keepExam(title = "Exam 2025") {
  giveAnswers();
  await prepare();
  seedPlan(db, [map().parts.find((part) => part.title === title)!.id]);
}

beforeEach(() => {
  db = createTutoringDb();
  silenceLogs("error", "warn");
});

test("its solutions stay closed without its file, and when nobody finds them again", async () => {
  addLectureAndSolutions(db);
  await keepExam();
  expect(closed()).toEqual(["Exam 2025", "Solutions"]);

  // An update for something else, in which the answer misses them.
  upload(NEW, { name: "Slides" }, ["The mode."]);
  giveAnswers({ match_solutions: () => ({ solves: [] }) });
  await prepare();
  expect(closed()).toEqual(["Exam 2025", "Solutions"]);

  remove(EXAM);
  giveAnswers();
  await prepare();
  expect(closed()).toEqual(["Exam 2025", "Solutions"]);
  expect(open()).toEqual(["Another lecture", "Script", "Slides"]);
});

test("solutions that are deleted and come back are closed again", async () => {
  addLectureAndSolutions(db);
  await keepExam();
  const { id, name } = db.tables.materials.at(-1)!;
  for (const each of [EXAM, String(id)]) remove(each);
  giveAnswers();
  await prepare();
  expect(open()).toEqual(["Another lecture", "Script"]);
  upload(NEW, { name: String(name) }, ["1 (a) The variance is 4."]);
  giveAnswers();
  await prepare();
  expect(open()).toEqual(["Another lecture", "Script"]);
});

test("a collection that prints it stays closed, also after a change by hand", async () => {
  remove(EXAM);
  upload(EXAM, { name: "Exam 2025" }, [PROBLEM], "exercise");
  upload(
    NEW,
    { name: "Exam collection" },
    [PROBLEM, OTHER_PROBLEM],
    "exercise",
  );
  await keepExam();
  remove(EXAM);
  giveAnswers();
  await prepare();
  expect(open()).toEqual(["Script"]);

  giveAnswers();
  await course.run((attempt) =>
    changeTopics(COURSE, attempt, {
      part: map().parts.find(({ title }) => title === "Script")!.id,
      wish: "Name them better",
    }),
  );
  expect(open()).toEqual(["Script"]);
});

test("it is known again under another title, and another exam isn't", async () => {
  remove(EXAM);
  upload(EXAM, { name: "Exam 2025" }, [PROBLEM], "exercise");
  await keepExam();
  remove(EXAM);
  giveAnswers();
  await prepare();
  upload(NEW, { name: "Exam summer" }, [PROBLEM], "exercise");
  upload(
    "aaaaaaaa-0000-4000-8000-000000000008",
    { name: "Exam winter" },
    [OTHER_PROBLEM],
    "exercise",
  );
  giveAnswers();
  await prepare();
  expect(closed()).toEqual(["Exam summer"]);
  expect(open()).toEqual(["Exam winter", "Script"]);
  expect(map().questions.some(({ part }) => part === kept()[0])).toBe(true);
});

test("its new version stays closed when it is taken for a sheet", async () => {
  remove(EXAM);
  upload(EXAM, { name: "Exam 2025" }, [PROBLEM], "exercise");
  await keepExam();
  upload(
    NEW,
    { name: "Exam 2025", replaces: EXAM },
    [`Corrected. ${PROBLEM}`],
    "exercise",
  );
  giveAnswers({
    find_parts: (sent) => {
      const { parts } = usual.find_parts(sent);
      return sent.includes("Exam 2025")
        ? { parts: [{ ...parts[0]!, kind: "exercises" }] }
        : { parts };
    },
  });
  await prepare();
  expect(map().parts.find(({ id }) => id === kept()[0])).toMatchObject({
    kind: "exam",
    gone: false,
  });
  expect(open()).toEqual(["Script"]);
});

test("the one that was kept stays the one, when it is uploaded twice", async () => {
  remove(EXAM);
  upload(EXAM, { name: "Exam 2025" }, [PROBLEM], "exercise");
  await keepExam();
  upload(NEW, { name: "Exam (scan)" }, [PROBLEM], "exercise");
  giveAnswers();
  await prepare();
  expect(open()).toEqual(["Script"]);
  expect(map().parts.find(({ id }) => id === kept()[0])!.repeats).toBeNull();
});

const THIRD_PROBLEM =
  "A third problem asks how long a queue at a bakery becomes on a Sunday morning when every customer needs two minutes and new ones keep arriving all the time.";
const OTHER_FILE = "aaaaaaaa-0000-4000-8000-000000000008";
const again = async (over = {}) => {
  giveAnswers(over);
  await prepare();
};
/** A kept exam with enough text to know it again. */
async function keepProblem() {
  remove(EXAM);
  upload(EXAM, { name: "Exam 2025" }, [PROBLEM], "exercise");
  await keepExam();
}

test("another exam with its title doesn't take its place", async () => {
  await keepProblem();
  remove(EXAM);
  await again();
  upload(NEW, { name: "Exam 2025" }, [OTHER_PROBLEM], "exercise");
  upload(OTHER_FILE, { name: "Exam winter" }, [PROBLEM], "exercise");
  await again();
  expect(closed()).toEqual(["Exam winter"]);
  expect(open()).toEqual(["Exam 2025", "Script"]);
});

test("what comes only after it was deleted is closed too, when it belongs to it", async () => {
  await keepProblem();
  remove(EXAM);
  await again();
  upload(
    NEW,
    { name: "Exam collection" },
    [PROBLEM, OTHER_PROBLEM, THIRD_PROBLEM],
    "exercise",
  );
  // The first update after the deletion, and a second one from the stored map.
  await again();
  addLectureAndSolutions(db);
  await again();
  expect(open()).toEqual(["Another lecture", "Script"]);
  expect(closed()).toEqual(["Exam 2025", "Exam collection", "Solutions"]);
});

test("solutions of something else stay open while it is gone", async () => {
  await keepExam();
  remove(EXAM);
  addLectureAndSolutions(db);
  await again({ match_solutions: () => ({ solves: [] }) });
  expect(open()).toEqual(["Another lecture", "Script", "Solutions"]);
});

test("another exam in the new version of its file is another one", async () => {
  remove(EXAM);
  upload(EXAM, { name: "Exams" }, [PROBLEM, OTHER_PROBLEM], "exercise");
  const two = {
    find_parts: (sent: string) =>
      sent.includes("MATERIAL: Exams")
        ? {
            parts: [
              { title: "One", kind: "exam", from: 1 },
              { title: "Two", kind: "exam", from: 2 },
            ],
          }
        : usual.find_parts(sent),
  };
  await again(two);
  // Named by its page, because the file prints no title.
  const { id } = map().parts.find(({ title }) => title === "Exams, p. 2")!;
  seedPlan(db, [id]);
  upload(
    NEW,
    { name: "Exams", replaces: EXAM },
    [PROBLEM, THIRD_PROBLEM],
    "exercise",
  );
  await again(two);
  expect(map().parts.find((part) => part.id === id)!.gone).toBe(true);
  expect(openDocuments(map(), kept())).toContainEqual(
    expect.objectContaining({ materialId: NEW, closedPages: [] }),
  );

  upload(OTHER_FILE, { name: "Exam winter" }, [OTHER_PROBLEM], "exercise");
  await again();
  expect(closed()).toEqual(["Exam winter"]);
});

test("a better scan of it is still the same exam", async () => {
  await keepProblem();
  upload(
    NEW,
    { name: "Exam 2025", replaces: EXAM },
    // Nothing that the bad scan had in common with it.
    [THIRD_PROBLEM],
    "exercise",
  );
  await again();
  expect(closed()).toEqual(["Exam 2025"]);
  expect(open()).toEqual(["Script"]);
});

test("in a new version only its new pages are closed", async () => {
  remove(EXAM);
  upload(EXAM, { name: "Exam 2025" }, ["Notes", PROBLEM], "exercise");
  const from = (page: number) => ({
    find_parts: (sent: string) =>
      sent.includes("MATERIAL: Exam 2025")
        ? {
            parts: [
              { title: "Notes", kind: "other", from: 1 },
              { title: "The exam", kind: "exam", from: page },
            ],
          }
        : usual.find_parts(sent),
  });
  await again(from(2));
  seedPlan(db, [map().parts.find(({ kind }) => kind === "exam")!.id]);
  upload(
    NEW,
    { name: "Exam 2025", replaces: EXAM },
    ["Notes", "More", "Even more", PROBLEM],
    "exercise",
  );
  await again(from(4));
  expect(closedPages(map(), kept())).toEqual([
    { materialId: NEW, name: "Exam 2025", pageFrom: 4, pageTo: 4 },
  ]);
});

test("a collection opens when its new version doesn't print it any more", async () => {
  remove(EXAM);
  upload(EXAM, { name: "Exam 2025" }, [PROBLEM], "exercise");
  upload(
    NEW,
    { name: "Exam collection" },
    [PROBLEM, OTHER_PROBLEM],
    "exercise",
  );
  await keepExam();
  expect(open()).toEqual(["Script"]);
  upload(
    OTHER_FILE,
    { name: "Exam collection", replaces: NEW },
    [OTHER_PROBLEM, THIRD_PROBLEM],
    "exercise",
  );
  await again();
  expect(open()).toEqual(["Exam collection", "Script"]);
});

test("a task made from it stays withheld without its file", async () => {
  await keepExam();
  handIn(db, "42");
  const [task] = db.tables.tasks;
  Object.assign(task!, {
    material_ids: [EXAM],
    created_at: "2026-01-01T00:00:00Z",
  });
  const isHidden = () =>
    isWithheld(
      task as unknown as Parameters<typeof isWithheld>[0],
      map(),
      planSchema.parse(JSON.parse(fileOf(db, "plan.json")!)),
    );
  expect(isHidden()).toBe(true);
  remove(EXAM);
  giveAnswers();
  await prepare();
  expect(isHidden()).toBe(true);
  // Also when the exam is there again as another file.
  upload(NEW, { name: "Exam 2025" }, ["Problem 1 (10 points)"], "exercise");
  giveAnswers();
  await prepare();
  expect(isHidden()).toBe(true);
});

test("work that ends after a new version came names the pages as they are now", async () => {
  const { openChapter, storeChapter, storePassage } =
    await import("./topic-steps");
  remove(SCRIPT);
  upload(SCRIPT, { name: "Script" }, [MEAN, VARIANCE]);
  await keepExam();
  course.study("t1", "See [[Script p. 1]] and [[Old Script p. 1]].");
  course.study("t2");
  for (const row of db.tables.sessions) {
    Object.assign(row, { working: true, turn: 1 });
  }
  const run = (topic: string) => ({ sessionId: `session-${topic}`, turn: 1 });
  const { chapter, moves } = (await openChapter(run("t1")))!;

  upload(NEW, { name: "Script", replaces: SCRIPT }, ["Cover", MEAN, VARIANCE]);
  upload("aaaaaaaa-0000-4000-8000-000000000008", { name: "Old Script" }, [
    "The mode.",
  ]);
  const topic = (title: string, from: number) => ({
    title,
    question: "?",
    passages: [{ from, to: from }],
    terms: [],
  });
  giveAnswers({
    cut_topics: (sent) => ({
      place: "",
      plan: [],
      topics: sent.includes("Cover")
        ? [topic("Mean", 2), topic("Variance", 3)]
        : [topic("Mode", 1)],
      aside: [],
    }),
  });
  await prepare();
  const moved = "See [[Script p. 2]] and [[Old Script p. 1]].";
  expect(fileOf(db, "chapters/t1.md")).toBe(moved);

  await storePassage(
    run("t1"),
    { passage: chapter, mark: "wrong", note: "" },
    { replacement: "Better: [[Script p. 1]].", reply: "Yes.", moves },
  );
  expect(fileOf(db, "chapters/t1.md")).toBe("Better: [[Script p. 2]].");
  expect(JSON.parse(fileOf(db, "chapters/t1-notes.json")!)).toEqual([
    expect.objectContaining({ reply: "Yes.", changed: true }),
  ]);
  await storeChapter(run("t2"), "Variance [[Script p. 2]].", moves, {
    isOverview: false,
    questions: [],
  });
  expect(fileOf(db, "chapters/t2.md")).toBe("Variance [[Script p. 3]].");
});

test("a chapter stored while an update ends is not overwritten", async () => {
  remove(SCRIPT);
  upload(SCRIPT, { name: "Script" }, [MEAN, VARIANCE]);
  await keepExam();
  course.study("t1", "First [[Script p. 1]].");
  upload(NEW, { name: "Script", replaces: SCRIPT }, ["Cover", MEAN, VARIANCE]);
  giveAnswers();
  const rpc = db.rpc.bind(db);
  let calls = 0;
  vi.spyOn(db, "rpc").mockImplementation((name, args) => {
    if (++calls === 1) {
      db.tables.course_files.find(
        (row) => row.name === "chapters/t1.md",
      )!.content = "Second [[Script p. 1]].";
    }
    return rpc(name, args);
  });
  await prepare();
  expect(calls).toBe(2);
  expect(fileOf(db, "chapters/t1.md")).toBe("Second [[Script p. 2]].");
});

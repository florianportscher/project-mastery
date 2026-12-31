// @vitest-environment node
import { beforeEach, expect, test, vi } from "vitest";
import {
  addLectureAndSolutions,
  giveAnswers,
  lateFiles,
  MEAN,
  MEDIAN,
  NEW,
  usual,
} from "@/features/tutoring/workflows/preparation-testing";
import {
  COURSE,
  createTutoringDb,
  EXAM,
  seedPlan,
} from "@/features/tutoring/workflows/tutoring-testing";
import { groupViews } from "@/features/tutoring/domain/exercise-groups";
import { silenceLogs } from "@/lib/log-testing";
import { markAdminClient, type Supabase } from "@/lib/supabase/types";

/** The groups of the exercises in a preparation and in the updates after it. */

vi.mock("server-only", () => ({}));
const LATER = "aaaaaaaa-0000-4000-8000-000000000008";
let db = createTutoringDb();
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => markAdminClient(db as unknown as Supabase),
}));

const { prepareCourse } = await import("./prepare-course");

const course = lateFiles(() => db);
const { map, remove, upload } = course;
const prepare = () => course.run((attempt) => prepareCourse(COURSE, attempt));

beforeEach(() => {
  db = createTutoringDb();
  silenceLogs("error", "warn");
});

type Counts = "full" | "little" | "none";
/** Every exercise a quick check that counts as much. */
const checks = (counts: Counts) => ({
  group_exercises: (sent: string) => ({
    ...usual.group_exercises(sent),
    groups: [{ group: "A", name: "Quick checks" }],
  }),
  grade_exercises: (sent: string) => ({
    graded: usual
      .grade_exercises(sent)
      .graded.map((each) => ({ ...each, counts })),
  }),
});
const examPart = () => map().parts.find(({ kind }) => kind === "exam")?.id;
/** The group and the worth of the exercises, each combination once. */
const graded = () => [
  ...new Set(
    map()
      .questions.filter(({ part }) => part !== examPart())
      .map(({ group, weight }) => `${group} ${weight}`),
  ),
];
/** Takes the exam away, and gives what brings it back. */
function withoutExam() {
  const { materials, chunks } = db.tables;
  const material = materials.find(({ id }) => id === EXAM)!;
  const own = chunks.filter(({ material_id }) => material_id === EXAM);
  remove(EXAM);
  return (id: string = EXAM) => {
    db.tables.materials.push({ ...material, id });
    db.tables.chunks.push(
      ...own.map((chunk) => ({
        ...chunk,
        id: `${id}-${String(chunk.id)}`,
        material_id: id,
      })),
    );
  };
}
const uploadExercises = () =>
  upload(NEW, { name: "Script 2" }, [MEAN], "exercise");

test("the groups outlive every update, and a new exam only measures anew", async () => {
  const bringExam = withoutExam();
  uploadExercises();
  let models = giveAnswers(checks("little"));
  await prepare();
  expect(models.group_exercises.prompts).toHaveLength(1);
  expect(models.grade_exercises.prompts).toHaveLength(1);
  expect(models.grade_exercises.prompts[0]).toContain("There is no old exam");
  const groups = [{ id: "G1", name: "Quick checks", weight: "little" }];
  expect(map().groups).toEqual(groups);
  expect(graded()).toEqual(["G1 little"]);

  // Another lecture has none, so nothing is asked.
  addLectureAndSolutions(db);
  models = giveAnswers();
  await prepare();
  expect(models.group_exercises.prompts).toHaveLength(0);
  expect(models.grade_exercises.prompts).toHaveLength(0);
  expect(map().groups).toEqual(groups);
  expect(graded()).toEqual(["G1 little"]);

  bringExam();
  models = giveAnswers(checks("full"));
  await prepare();
  expect(models.group_exercises.prompts).toHaveLength(0);
  expect(models.grade_exercises.prompts).toHaveLength(1);
  expect(models.grade_exercises.prompts[0]).toContain("- Compute the variance");
  expect(map().groups).toEqual([{ ...groups[0], weight: "full" }]);
  expect(graded()).toEqual(["G1 full"]);
  // An exam's question is in no group.
  expect(
    map().questions.filter(({ part, group }) => part === examPart() && group),
  ).toEqual([]);
});

test("a new exam that measured nothing is tried again with the next update", async () => {
  const bringExam = withoutExam();
  uploadExercises();
  giveAnswers(checks("little"));
  await prepare();

  bringExam();
  giveAnswers({ grade_exercises: () => ({ graded: "?" }) });
  await prepare();
  expect(graded()).toEqual(["G1 little"]);
  expect(map().gradeAgain).toBe(true);

  addLectureAndSolutions(db);
  let models = giveAnswers(checks("full"));
  await prepare();
  expect(models.grade_exercises.prompts).toHaveLength(1);
  expect(graded()).toEqual(["G1 full"]);
  expect(map().gradeAgain).toBeUndefined();

  upload(LATER, { name: "Script 3" }, ["The mode."]);
  models = giveAnswers();
  await prepare();
  expect(models.grade_exercises.prompts).toHaveLength(0);
});

test("a kept exam measures nothing in an update, also when it comes back", async () => {
  giveAnswers();
  await prepare();
  seedPlan(db, [examPart()!]);
  uploadExercises();
  let models = giveAnswers(checks("little"));
  await prepare();
  expect(models.group_exercises.prompts[0]).not.toContain("OLD EXAM");
  expect(models.grade_exercises.prompts[0]).toContain("There is no old exam");

  const bringExam = withoutExam();
  giveAnswers();
  await prepare();
  bringExam(LATER);
  models = giveAnswers();
  await prepare();
  expect(map().parts.filter(({ kind }) => kind === "exam")).toHaveLength(1);
  expect(models.grade_exercises.prompts).toHaveLength(0);
  expect(graded()).toEqual(["G1 little"]);
});

test("a sheet that prints a kept exam is sorted only when it is open again", async () => {
  const PROBLEM =
    "Problem 1. A factory fills bottles with a mean of one litre and the inspector draws a sample of forty bottles to decide whether the machine must be stopped today.";
  const kinds = {
    find_parts: (sent: string) =>
      sent.includes("MATERIAL: Sheet")
        ? { parts: [{ title: "Sheet", kind: "exercises", from: 1 }] }
        : usual.find_parts(sent),
  };
  remove(EXAM);
  upload(EXAM, { name: "Exam 2025" }, [PROBLEM], "exercise");
  giveAnswers();
  await prepare();
  seedPlan(db, [examPart()!]);

  upload(NEW, { name: "Sheet" }, [PROBLEM], "exercise");
  let models = giveAnswers({ ...checks("little"), ...kinds });
  await prepare();
  expect(models.group_exercises.prompts).toHaveLength(0);
  expect(models.grade_exercises.prompts).toHaveLength(0);
  expect(groupViews(map())).toEqual([]);

  seedPlan(db, []);
  addLectureAndSolutions(db);
  models = giveAnswers({ ...checks("little"), ...kinds });
  await prepare();
  expect(models.group_exercises.prompts).toHaveLength(1);
  expect(graded()).toEqual(["G1 little"]);
});

test("in a new version of a file the same exercise keeps its group", async () => {
  uploadExercises();
  giveAnswers(checks("little"));
  await prepare();

  upload(
    LATER,
    { name: "Script 2", replaces: NEW },
    [MEDIAN, MEAN],
    "exercise",
  );
  const models = giveAnswers({
    list_tasks: () => ({
      tasks: [1, 2].map((number) => ({
        label: `Problem ${number}`,
        from: number,
        to: number,
        points: null,
        questions: [{ label: "", points: null, asks: `New asks ${number}` }],
      })),
    }),
    group_exercises: () => ({
      groups: [{ group: "B", name: "Programs" }],
      sorted: [{ exercise: 1, group: "B" }],
    }),
  });
  await prepare();
  // Only the one that wasn't there before is asked about.
  const [sent] = models.group_exercises.prompts;
  expect(sent).toContain("A. Quick checks");
  expect(sent).toContain("New asks 1");
  expect(sent).not.toContain("New asks 2");
  expect(
    map()
      .questions.filter(({ asks }) => asks.startsWith("New asks"))
      .map(({ asks, group }) => [asks, group]),
  ).toEqual([
    ["New asks 1", "G2"],
    ["New asks 2", "G1"],
  ]);
});

test("without a usable answer the Course is ready, and the next update asks again", async () => {
  uploadExercises();
  let models = giveAnswers({
    group_exercises: () => ({ groups: "?" }),
    grade_exercises: () => ({ graded: "?" }),
  });
  await prepare();
  expect(models.group_exercises.prompts).toHaveLength(2);
  expect(models.grade_exercises.prompts).toHaveLength(2);
  expect(map().groups ?? []).toEqual([]);
  expect(graded()).toEqual(["undefined undefined"]);

  addLectureAndSolutions(db);
  models = giveAnswers(checks("none"));
  await prepare();
  expect(graded()).toEqual(["G1 none"]);
});

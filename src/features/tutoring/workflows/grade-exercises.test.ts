// @vitest-environment node
import { beforeEach, expect, test, vi } from "vitest";
import {
  addLectureAndSolutions,
  giveAnswers,
  lateFiles,
  MEAN,
  NEW,
  usual,
} from "@/features/tutoring/workflows/preparation-testing";
import {
  COURSE,
  createTutoringDb,
  EXAM,
} from "@/features/tutoring/workflows/tutoring-testing";
import { silenceLogs } from "@/lib/log-testing";
import { markAdminClient, type Supabase } from "@/lib/supabase/types";

/** The groups of the exercises in a preparation and in the updates after it. */

vi.mock("server-only", () => ({}));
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

test("the groups of the exercises outlive an update, and a new exam grades all again", async () => {
  const checks = (sent: string, counts = "little") => ({
    ...usual.grade_exercises(sent),
    groups: [{ group: "A", name: "Quick checks" }],
    graded: usual
      .grade_exercises(sent)
      .graded.map((each) => ({ ...each, counts })),
  });
  // Without the exam, and with an exercise in the lecture.
  const { materials, chunks } = db.tables;
  const exam = {
    material: materials.find(({ id }) => id === EXAM)!,
    chunks: chunks.filter(({ material_id }) => material_id === EXAM),
  };
  remove(EXAM);
  upload(NEW, { name: "Script 2" }, [MEAN], "exercise");
  let models = giveAnswers({ grade_exercises: (sent) => checks(sent) });
  await prepare();
  expect(models.grade_exercises.prompts).toHaveLength(1);
  expect(models.grade_exercises.prompts[0]).toContain("There is no old exam.");
  const groups = [{ id: "G1", name: "Quick checks", weight: "little" }];
  const grades = () =>
    map()
      .questions.filter(({ part }) => part !== examPart())
      .map(({ group, weight }) => [group, weight]);
  const examPart = () => map().parts.find(({ kind }) => kind === "exam")?.id;
  expect(map().groups).toEqual(groups);
  expect(new Set(grades().map(String))).toEqual(new Set(["G1,"]));

  // Another lecture has none, so nothing is asked.
  addLectureAndSolutions(db);
  models = giveAnswers();
  await prepare();
  expect(models.grade_exercises.prompts).toHaveLength(0);
  expect(map().groups).toEqual(groups);
  expect(new Set(grades().map(String))).toEqual(new Set(["G1,"]));

  db.tables.materials.push(exam.material);
  db.tables.chunks.push(...exam.chunks);
  models = giveAnswers({ grade_exercises: (sent) => checks(sent, "full") });
  await prepare();
  expect(models.grade_exercises.prompts).toHaveLength(1);
  expect(models.grade_exercises.prompts[0]).toContain("A. Quick checks");
  expect(models.grade_exercises.prompts[0]).toContain("- Compute the variance");
  expect(map().groups).toEqual([{ ...groups[0], weight: "full" }]);
  // An exam's question is in no group.
  expect(
    map().questions.filter(({ part, group }) => part === examPart() && group),
  ).toEqual([]);
});

test("without a usable grade the Course is ready all the same", async () => {
  upload(NEW, { name: "Script 2" }, [MEAN], "exercise");
  const models = giveAnswers({ grade_exercises: () => ({ graded: "?" }) });
  await prepare();
  expect(models.grade_exercises.prompts).toHaveLength(2);
  expect(map().groups).toBeUndefined();
  expect(map().questions.length).toBeGreaterThan(2);
});

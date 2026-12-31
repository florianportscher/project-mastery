// @vitest-environment node
import { beforeEach, expect, test, vi } from "vitest";
import {
  COURSE,
  createTutoringDb,
  EXAM,
  SCRIPT,
  seedPrepared,
  STUDENT,
} from "@/features/tutoring/workflows/tutoring-testing";
import { silenceLogs } from "@/lib/log-testing";
import { markAdminClient, type Supabase } from "@/lib/supabase/types";

vi.mock("server-only", () => ({}));
let db = createTutoringDb();
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => markAdminClient(db as unknown as Supabase),
}));
/** What happens while a workflow sleeps, by the seconds since the start. */
let during: Record<number, () => void> = {};
let passed = 0;
vi.mock("workflow", () => ({
  sleep: vi.fn(async (ms: number) => {
    const until = passed + ms / 1_000;
    for (const [second, happen] of Object.entries(during)) {
      if (Number(second) > passed && Number(second) <= until) {
        vi.setSystemTime(NOW + Number(second) * 1_000);
        happen();
      }
    }
    passed = until;
    vi.setSystemTime(NOW + until * 1_000);
    if (passed > 1_000) throw new Error("It never ends.");
  }),
}));
const { prepareCourse, readParts } = vi.hoisted(() => ({
  prepareCourse: vi.fn<(courseId: string, attempt: number) => Promise<void>>(),
  readParts: vi.fn<(run: object, document: object) => Promise<object[]>>(),
}));
const changeTopics = vi.hoisted(() => vi.fn());
vi.mock("./prepare-course", () => ({
  changeTopics,
  prepareCourse,
  readParts,
  Superseded: class extends Error {},
}));

const { followCourse, followMaterial } = await import("./follow-material");
const { holdPreparation, noteUploading } =
  await import("@/features/tutoring/server/preparation-store");

const NOW = Date.parse("2026-12-30T10:00:00Z");
/** The Student's own request, on the client of the page. */
const client = () => db as unknown as Supabase;
const at = (second: number) => new Date(NOW + second * 1_000).toISOString();
const material = (id: string) =>
  db.tables.materials.find((row) => row.id === id)!;
const finishReading = (id: string, second: number) =>
  Object.assign(material(id), {
    parse_status: "parsed",
    heartbeat_at: at(second),
  });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  passed = 0;
  db = createTutoringDb();
  for (const row of db.tables.materials) {
    Object.assign(row, {
      parse_status: "parsing",
      parse_start_failed: false,
      heartbeat_at: at(0),
    });
  }
  during = {
    12: () => finishReading(SCRIPT, 12),
    31: () => finishReading(EXAM, 31),
  };
  prepareCourse.mockReset();
  readParts.mockReset().mockResolvedValue([]);
  silenceLogs("error");
  return () => vi.useRealTimers();
});

test("looks through its Material at once, and prepares the Course a minute after the last one", async () => {
  readParts.mockImplementation(async () => {
    expect(passed).toBeLessThan(20);
    return [];
  });
  await followMaterial(COURSE, SCRIPT);
  expect(readParts).toHaveBeenCalledWith(
    { courseId: COURSE, attempt: null },
    { id: "D1", materialId: SCRIPT, name: "Script" },
  );
  expect(prepareCourse).toHaveBeenCalledExactlyOnceWith(COURSE, 1);
  expect(passed).toBeGreaterThanOrEqual(31 + 60);
  expect(passed).toBeLessThan(31 + 70);
  expect(db.tables.preparations).toEqual([
    expect.objectContaining({ course_id: COURSE, owner: STUDENT, attempt: 1 }),
  ]);
});

test("a later file starts the countdown again", async () => {
  during[80] = () => {
    db.tables.materials.push({
      ...material(EXAM),
      id: "late",
      parse_status: "parsing",
      heartbeat_at: at(80),
    });
  };
  during[100] = () => finishReading("late", 100);
  await followMaterial(COURSE, SCRIPT);
  expect(prepareCourse).toHaveBeenCalledOnce();
  expect(passed).toBeGreaterThanOrEqual(160);
});

test("of two that wait only one starts it", async () => {
  during = {};
  finishReading(SCRIPT, -70);
  finishReading(EXAM, -70);
  await Promise.all([
    followMaterial(COURSE, SCRIPT),
    followMaterial(COURSE, EXAM),
  ]);
  expect(prepareCourse).toHaveBeenCalledOnce();
});

test("it doesn't start once the Student waits for more files, or started it", async () => {
  for (const status of ["cleared", "running", "ready"]) {
    db.tables.preparations = [
      {
        course_id: COURSE,
        owner: STUDENT,
        status,
        attempt: 1,
        heartbeat_at: at(200),
      },
    ];
    await followMaterial(COURSE, SCRIPT);
  }
  expect(prepareCourse).not.toHaveBeenCalled();
});

test("a file that can't be read holds up nobody, and one that is gone nothing", async () => {
  during[31] = () => Object.assign(material(EXAM), { parse_status: "failed" });
  await followMaterial(COURSE, EXAM);
  expect(readParts).not.toHaveBeenCalled();
  expect(prepareCourse).toHaveBeenCalledOnce();

  prepareCourse.mockReset();
  db.tables.courses = [];
  db.tables.materials = [];
  await followMaterial(COURSE, SCRIPT);
  expect(prepareCourse).not.toHaveBeenCalled();
});

test("trouble with one Material doesn't keep the Course from being prepared", async () => {
  readParts.mockRejectedValue(new Error("The AI gave no usable answer."));
  await followMaterial(COURSE, SCRIPT);
  expect(prepareCourse).toHaveBeenCalledOnce();
});

test("an upload that takes long holds it up, and one that breaks off doesn't", async () => {
  // The page says every 20 seconds that a file is on its way, up to 191.
  for (let second = 51; second <= 191; second += 20) {
    during[second] = () => void noteUploading(client(), COURSE);
  }
  await followMaterial(COURSE, SCRIPT);
  expect(prepareCourse).toHaveBeenCalledOnce();
  expect(passed).toBeGreaterThanOrEqual(191 + 45 + 60);
  expect(passed).toBeLessThan(191 + 45 + 70);
});

test("what the Student does at the last moment counts more than the start", async () => {
  let isHeld = false;
  // "Wait" arrives after the countdown was looked at, before the claim.
  const from = db.from.bind(db);
  vi.spyOn(db, "from").mockImplementation((table) => {
    const query = from(table);
    if (table === "preparations" && passed >= 91 && !isHeld) {
      const insert = query.insert.bind(query);
      query.insert = (row) => {
        if (!isHeld) {
          isHeld = true;
          db.tables.preparations.push({
            course_id: COURSE,
            owner: STUDENT,
            status: "cleared",
            progress: null,
            attempt: 1,
            heartbeat_at: at(92),
          });
        }
        return insert(row);
      };
    }
    return query;
  });
  await followMaterial(COURSE, SCRIPT);
  expect(isHeld).toBe(true);
  expect(prepareCourse).not.toHaveBeenCalled();
});

test("an upload changes nothing after the Student said wait", async () => {
  finishReading(SCRIPT, 0);
  finishReading(EXAM, 0);
  vi.setSystemTime(NOW + 5_000);
  await holdPreparation(client(), COURSE);
  await noteUploading(client(), COURSE);
  expect(db.tables.preparations).toEqual([
    expect.objectContaining({ status: "cleared", progress: null }),
  ]);
});

test("a file that is read while the preparation runs is taken in after it", async () => {
  const ready = (second: number) => {
    seedPrepared(db);
    const [row, later] = db.tables.preparations.splice(0);
    db.tables.preparations = [
      { ...row, ...later, attempt: row!.attempt, heartbeat_at: at(second) },
    ];
  };
  prepareCourse.mockImplementationOnce(async () => {
    db.tables.materials.push({
      ...material(EXAM),
      id: "late",
      heartbeat_at: at(passed),
    });
    ready(passed + 10);
  });
  await followMaterial(COURSE, SCRIPT);
  expect(prepareCourse.mock.calls).toEqual([
    [COURSE, 1],
    [COURSE, 2],
  ]);
});

test("a change of topics is no update, and a deletion brings one", async () => {
  during = {};
  finishReading(SCRIPT, -500);
  finishReading(EXAM, -500);
  seedPrepared(db);
  const wish = { part: "P1", wish: "Split it" };
  await followCourse(COURSE, 2, wish);
  expect(changeTopics).toHaveBeenCalledExactlyOnceWith(COURSE, 2, wish);
  expect(prepareCourse).not.toHaveBeenCalled();

  db.tables.materials.pop();
  await followCourse(COURSE, null);
  expect(prepareCourse).toHaveBeenCalledOnce();
  expect(passed).toBeGreaterThanOrEqual(60);
});

// @vitest-environment node
import { beforeEach, expect, test, vi } from "vitest";
import {
  COURSE,
  createTutoringDb,
  EXAM,
  SCRIPT,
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
vi.mock("./prepare-course", () => ({
  prepareCourse,
  readParts,
  Superseded: class extends Error {},
}));

const { followMaterial } = await import("./follow-material");

const NOW = Date.parse("2026-12-30T10:00:00Z");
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

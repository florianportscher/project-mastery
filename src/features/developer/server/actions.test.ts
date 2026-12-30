// @vitest-environment node
import { beforeEach, expect, test, vi } from "vitest";
import { fakeSupabase } from "@/lib/supabase/testing";

const COURSE = "aaaaaaaa-c000-4000-8000-000000000001";
let signedIn = true;
/** What `clear_course_data` answers; pgTAP tests what it deletes. */
let answer = "cleared";
const calls: unknown[] = [];
const db = fakeSupabase({
  tables: {},
  functions: {
    clear_course_data: (args) => {
      calls.push(args);
      return answer;
    },
  },
});

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/user", () => ({
  getUser: async () => (signedIn ? { id: "u1" } : null),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => db }));

const { clearCourseData } = await import("./actions");

beforeEach(() => {
  signedIn = true;
  answer = "cleared";
  calls.length = 0;
});

test("clears what was asked for, and says why it was refused", async () => {
  const input = { courseId: COURSE, what: "topics" as const };
  expect(await clearCourseData(input)).toMatchObject({ ok: true });
  expect(calls).toEqual([{ course_id: COURSE, what: "topics" }]);

  answer = "busy";
  expect(await clearCourseData(input)).toMatchObject({
    ok: false,
    message: expect.stringContaining("Wait until it is done"),
  });
  answer = "reading";
  expect(await clearCourseData(input)).toMatchObject({
    ok: false,
    message: expect.stringContaining("still being read"),
  });
  answer = "not_found";
  expect(await clearCourseData(input)).toMatchObject({
    ok: false,
    message: expect.stringContaining("Only a developer"),
  });
});

test("signed out or with unknown data nothing is asked of the database", async () => {
  expect(
    await clearCourseData({ courseId: COURSE, what: "files" as "topics" }),
  ).toMatchObject({ ok: false });
  signedIn = false;
  expect(
    await clearCourseData({ courseId: COURSE, what: "topics" }),
  ).toMatchObject({ ok: false });
  expect(calls).toEqual([]);
});

// @vitest-environment node
import { describe, expect, test, vi } from "vitest";
import { fakeSupabase } from "@/lib/supabase/testing";

const DEV = "11111111-1111-1111-1111-111111111111";
const COURSE = "aaaaaaaa-c000-4000-8000-000000000001";

const db = fakeSupabase({
  tables: {
    knowledge_map_builds: [
      {
        course_id: COURSE,
        app_commit: "abc",
        started_at: "2026-12-01T10:00:00+00:00",
        finished_at: "2026-11-30T10:30:00+00:00",
      },
    ],
    developer_flags: [],
  },
});

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => db }));

const { addFlag, isBuildFlagged } = await import("./developer-flags");

describe("a build flag", () => {
  test("is stored under the build the page showed", async () => {
    const stored = await addFlag({
      owner: DEV,
      courseId: COURSE,
      buildStartedAt: "2026-12-01T10:00:00Z",
      note: "wrong",
    });

    expect(stored).toBe("stored");
    expect(db.tables.developer_flags).toEqual([
      expect.objectContaining({
        app_commit: "abc",
        started_at: "2026-12-01T10:00:00+00:00",
      }),
    ]);
    expect(
      await isBuildFlagged(COURSE, {
        appCommit: "abc",
        startedAt: "2026-12-01T10:00:00+00:00",
      }),
    ).toBe(true);
  });

  test("sent before the migration, under finished_at, still shows as sent", async () => {
    db.tables.developer_flags.length = 0;
    db.tables.developer_flags.push({
      course_id: COURSE,
      chat_id: null,
      app_commit: "abc",
      started_at: null,
      finished_at: "2026-11-30T10:30:00+00:00",
    });

    const build = {
      appCommit: "abc",
      startedAt: "2026-12-01T10:00:00+00:00",
      finishedAt: "2026-11-30T10:30:00Z",
    };
    expect(await isBuildFlagged(COURSE, build)).toBe(true);
    expect(
      await isBuildFlagged(COURSE, {
        ...build,
        finishedAt: "2026-12-02T00:00:00Z",
      }),
    ).toBe(false);
  });

  test("is refused when the Course's build started since the page loaded", async () => {
    db.tables.developer_flags.length = 0;

    const stored = await addFlag({
      owner: DEV,
      courseId: COURSE,
      buildStartedAt: "2026-11-30T09:00:00Z",
      note: "wrong",
    });

    expect(stored).toBe("build-changed");
    expect(db.tables.developer_flags).toEqual([]);
  });
});

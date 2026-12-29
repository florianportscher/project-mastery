// @vitest-environment node
import { beforeEach, describe, expect, test, vi } from "vitest";
import { fakeSupabase, type FakeRow } from "@/lib/supabase/testing";
import type { Supabase } from "@/lib/supabase/types";

const STUDENT = "11111111-1111-1111-1111-111111111111";
const CLASSMATE = "22222222-2222-2222-2222-222222222222";

let db = fakeSupabase({ tables: { ai_usage: [] as FakeRow[] } });

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => db }));

const { getDailyUsage, isDailyLimitReached } = await import("./daily-limit");

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-08T15:30:00.000Z"));
});

/** Whether the Student is at the limit with these usage records stored. */
function reachedWith(records: FakeRow[]) {
  db = fakeSupabase({
    tables: { ai_usage: records },
  });
  return isDailyLimitReached(db as unknown as Supabase, STUDENT);
}

function spent(costUsd: number, createdAt = "2026-10-08T09:00:00.000Z") {
  return { owner: STUDENT, cost_usd: costUsd, created_at: createdAt };
}

describe("the Daily limit", () => {
  test("is open below the limit and reached at it", async () => {
    vi.stubEnv("AI_DAILY_LIMIT_USD", "1");

    expect(await reachedWith([spent(0.5), spent(0.49)])).toBe(false);
    expect(await reachedWith([spent(0.6), spent(0.4)])).toBe(true);
  });

  test("counts only today's spend since 00:00 UTC", async () => {
    vi.stubEnv("AI_DAILY_LIMIT_USD", "1");

    const reached = await reachedWith([
      spent(5, "2026-10-07T23:59:59.999Z"),
      spent(0.1, "2026-10-08T00:00:00.000Z"),
    ]);

    expect(reached).toBe(false);
  });

  test("counts only the Student's own spend", async () => {
    vi.stubEnv("AI_DAILY_LIMIT_USD", "1");

    const reached = await reachedWith([{ ...spent(5), owner: CLASSMATE }]);

    expect(reached).toBe(false);
  });

  test("counts the spend behind the first 1000 records of the day", async () => {
    vi.stubEnv("AI_DAILY_LIMIT_USD", "1");
    // 1000 free ones fill the one page the API returns per request.
    const free = Array.from({ length: 1000 }, (_, index) => ({
      ...spent(0, "2026-10-08T00:00:01.000Z"),
      id: `free-${String(index).padStart(4, "0")}`,
    }));
    db = fakeSupabase({
      tables: {
        ai_usage: [...free, { ...spent(1), id: "real" }],
      },
      maxRows: 1000,
    });

    const reached = await isDailyLimitReached(
      db as unknown as Supabase,
      STUDENT,
    );

    expect(reached).toBe(true);
  });

  test("never blocks without AI_DAILY_LIMIT_USD", async () => {
    vi.stubEnv("AI_DAILY_LIMIT_USD", "");

    const reached = await reachedWith([spent(1_000_000)]);

    expect(reached).toBe(false);
  });

  test("is reached from the start with a limit of 0", async () => {
    vi.stubEnv("AI_DAILY_LIMIT_USD", "0");

    const reached = await reachedWith([]);

    expect(reached).toBe(true);
  });

  test("refuses an invalid AI_DAILY_LIMIT_USD", async () => {
    vi.stubEnv("AI_DAILY_LIMIT_USD", "five dollars");

    await expect(reachedWith([])).rejects.toThrow(/AI_DAILY_LIMIT_USD/);
  });
});

test("Settings shows today's own spend, the limit and the reset", async () => {
  vi.stubEnv("AI_DAILY_LIMIT_USD", "2");
  db = fakeSupabase({
    tables: {
      ai_usage: [
        spent(0.8),
        spent(5, "2026-10-07T23:59:59.999Z"),
        { ...spent(1), owner: CLASSMATE },
      ],
    },
  });

  await expect(getDailyUsage(STUDENT)).resolves.toEqual({
    spentUsd: 0.8,
    limitUsd: 2,
    resetsAt: "2026-10-09T00:00:00.000Z",
  });
});

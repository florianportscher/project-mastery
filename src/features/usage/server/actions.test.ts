// @vitest-environment node
import { beforeEach, expect, test, vi } from "vitest";
import { fakeSupabase } from "@/lib/supabase/testing";

const DEVELOPER = "11111111-1111-1111-1111-111111111111";
let signedIn = true;
let allowed = true;
const createDb = () =>
  fakeSupabase({
    tables: { ai_task_settings: [] },
    primaryKeys: { ai_task_settings: ["owner", "task"] },
    canAccess: () => allowed,
  });
let db = createDb();

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/user", () => ({
  getUser: async () => (signedIn ? { id: DEVELOPER } : null),
  requireUser: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => db }));

const { saveTaskSettings } = await import("./actions");

const input = {
  task: "ingest",
  modelId: "meta/muse-ember-1.1",
  effort: "high" as const,
  instructions: "My prompt",
  enabled: null,
};

beforeEach(() => {
  signedIn = true;
  allowed = true;
  db = createDb();
});

test("saving again replaces the task's settings", async () => {
  expect(await saveTaskSettings(input)).toMatchObject({ ok: true });
  expect(
    await saveTaskSettings({ ...input, modelId: null, instructions: null }),
  ).toMatchObject({ ok: true });

  expect(db.tables.ai_task_settings).toEqual([
    expect.objectContaining({
      owner: DEVELOPER,
      task: "ingest",
      model_id: null,
      effort: "high",
      instructions: null,
    }),
  ]);
});

test("a model without a price and an empty prompt are refused with the reason", async () => {
  // The second is a name every object has.
  for (const modelId of ["acme/unpriced", "toString"]) {
    expect(await saveTaskSettings({ ...input, modelId })).toMatchObject({
      ok: false,
      message: "This model has no price.",
    });
  }
  expect(await saveTaskSettings({ ...input, instructions: " " })).toMatchObject(
    { ok: false, message: "The prompt is empty." },
  );
  expect(db.tables.ai_task_settings).toEqual([]);
});

test("without the flag or signed out nothing is stored", async () => {
  allowed = false;
  expect(await saveTaskSettings(input)).toEqual({
    ok: false,
    message: "Only a developer can change this.",
  });
  signedIn = false;
  expect(await saveTaskSettings(input)).toMatchObject({ ok: false });
  expect(db.tables.ai_task_settings).toEqual([]);
});

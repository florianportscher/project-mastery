// @vitest-environment node
import { beforeEach, expect, test, vi } from "vitest";
import type { Supabase } from "@/lib/supabase/types";

vi.mock("server-only", () => ({}));

const meteredEmbed = vi.fn();
vi.mock("@/features/usage/server", () => ({
  meteredEmbed: (...args: unknown[]) => meteredEmbed(...args),
}));
const loadChunkSources = vi.fn();
vi.mock("@/features/ingestion/server/course-chunks", () => ({
  loadChunkSources: (...args: unknown[]) => loadChunkSources(...args),
}));

const { searchChunks } = await import("./search-chunks");

const rpc = vi.fn();
const supabase = { rpc } as unknown as Supabase;

beforeEach(() => {
  vi.resetAllMocks();
  meteredEmbed.mockResolvedValue([[0.1, 0.2]]);
  rpc.mockResolvedValue({ data: [{ id: "a" }, { id: "b" }, { id: "c" }] });
  loadChunkSources.mockImplementation(async (_s, ids: string[]) =>
    ids.toReversed().map((id) => ({ id })),
  );
});

test("returns the nearest chunks first and leaves the excluded ones out", async () => {
  const found = await searchChunks(
    supabase,
    "course",
    "forces",
    new Set(["a"]),
  );

  expect(found.map((chunk) => chunk.id)).toEqual(["b", "c"]);
  expect(rpc).toHaveBeenCalledWith(
    "match_chunks",
    expect.objectContaining({ p_count: 12 }),
  );
});

test("refuses at the Daily limit", async () => {
  meteredEmbed.mockResolvedValue(null);

  await expect(searchChunks(supabase, "course", "forces")).rejects.toThrow(
    "daily limit",
  );
});

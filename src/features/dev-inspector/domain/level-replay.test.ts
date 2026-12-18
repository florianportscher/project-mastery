import { describe, expect, test } from "vitest";
import {
  levelChanges,
  type ReplayResult,
} from "@/features/dev-inspector/domain/level-replay";

const r = (id: string, verdict: ReplayResult["verdict"], day: string) => ({
  id,
  kcId: "k",
  verdict,
  day,
  disputed: false,
});

describe("levelChanges", () => {
  test("replays the Course's results up to each wanted one", () => {
    const all = [
      r("1", "with_help", "2026-12-01"),
      r("2", "right", "2026-12-02"),
      r("3", "right", "2026-12-03"),
    ];
    const changes = levelChanges(all, new Set(["2", "3"]), null);
    expect(changes.get("2")).toEqual({
      before: { level: "with_help", due: null },
      after: { level: "alone", due: "2026-12-03" },
    });
    expect(changes.get("3")?.after.level).toBe("kept");
    expect(changes.has("1")).toBe(false);
  });
});

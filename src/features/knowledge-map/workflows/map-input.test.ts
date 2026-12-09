import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { acyclicLinks } from "@/features/knowledge-map/domain/prerequisite-cycles";
import type { AdminSupabase } from "@/lib/supabase/types";
import {
  firstSourcePlaces,
  loadStoredLinks,
  withoutOwnKcs,
  type MapInput,
} from "./map-input";

const chunk = (id: string) => ({
  id,
  materialId: "m",
  heading: null,
  label: id,
  pageFrom: 1,
  pageTo: 1,
});
const kc = (id: string, origin: string, sources: string[]) => ({
  id,
  name: id,
  description: "",
  origin,
  sources,
});

function map(kcs: MapInput["kcs"], exercises: string[][]): MapInput {
  return {
    chunks: ["c0", "c1", "c2", "c3"].map(chunk),
    materials: [{ id: "m", name: "M" }],
    kcs,
    prerequisites: [],
    exercises,
  };
}

describe("firstSourcePlaces", () => {
  it("places an exercise KC right after the earliest KC its Exercise tests", () => {
    const places = firstSourcePlaces(
      map(
        [
          kc("a", "teaching", ["c1"]),
          kc("b", "teaching", ["c2"]),
          kc("x", "exercise", ["c3"]),
        ],
        [["x", "b", "a"]],
      ),
    );
    expect(places.get("a")).toBe(1);
    expect(places.get("x")).toBeGreaterThan(1);
    expect(places.get("x")).toBeLessThan(2);
  });

  it("keeps the first source's place without another KC in its Exercises", () => {
    const places = firstSourcePlaces(
      map([kc("x", "exercise", ["c3", "c2"])], [["x"]]),
    );
    expect(places.get("x")).toBe(2);
  });

  it("uses the earliest KC across two Exercises", () => {
    const places = firstSourcePlaces(
      map(
        [
          kc("a", "teaching", ["c2"]),
          kc("b", "teaching", ["c0"]),
          kc("x", "exercise", ["c3"]),
        ],
        [
          ["x", "a"],
          ["x", "b"],
        ],
      ),
    );
    expect(places.get("x")).toBe(0.5);
  });
});

describe("loadStoredLinks", () => {
  it("reads a retired KC's links too, so a revived KC cannot close a cycle", async () => {
    // a -> gone -> b, where `gone` is retired; b -> a would close a cycle.
    const rows = [
      { from_kc: "a", to_kc: "gone" },
      { from_kc: "gone", to_kc: "b" },
    ];
    const query = {
      select: () => query,
      eq: () => query,
      order: () => query,
      range: () => Promise.resolve({ data: rows, error: null }),
    };
    const supabase = { from: () => query } as unknown as AdminSupabase;

    const stored = await loadStoredLinks(supabase, "course");

    expect(stored).toEqual([
      { from: "a", to: "gone" },
      { from: "gone", to: "b" },
    ]);
    expect(acyclicLinks(stored, [{ from: "b", to: "a" }])).toEqual([]);
  });
});

describe("withoutOwnKcs", () => {
  it("hides a KC sourced only on the unit's chunks and keeps one sourced elsewhere", () => {
    const kcs = withoutOwnKcs(
      map(
        [
          kc("own", "teaching", ["c1", "c2"]),
          kc("shared", "teaching", ["c0", "c1"]),
          kc("other", "teaching", ["c3"]),
        ],
        [],
      ),
      ["c1", "c2"],
    ).kcs.map((k) => k.id);
    expect(kcs).toEqual(["shared", "other"]);
  });
});

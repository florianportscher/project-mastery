import { expect, test } from "vitest";
import { DEFAULT_SETTINGS, parseSettings } from "./map-settings";

test("saved settings fall back to the defaults when missing or invalid", () => {
  expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
  expect(parseSettings("{not json")).toEqual(DEFAULT_SETTINGS);
  expect(parseSettings('"text"')).toEqual(DEFAULT_SETTINGS);
  const parsed = parseSettings(
    JSON.stringify({ colorBy: "band", layers: { exercises: false } }),
  );
  expect(parsed.layers.exercises).toBe(false);
  expect(parsed.layers.prerequisites).toBe(true);
});

test("a malformed saved `layers` falls back key by key", () => {
  const layers = (value: unknown) =>
    parseSettings(JSON.stringify({ layers: value }));
  for (const value of ["all", null, [], 1]) {
    expect(layers(value)).toEqual(DEFAULT_SETTINGS);
  }
  const parsed = layers({
    exercises: "false",
    prerequisites: 0,
    retired: false,
  });
  expect(parsed.layers).toEqual(DEFAULT_SETTINGS.layers);
});

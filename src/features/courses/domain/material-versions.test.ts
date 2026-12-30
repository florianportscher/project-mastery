import { expect, test } from "vitest";
import { usedMaterials, versionsBefore } from "./material-versions";

const version = (id: string, replaces: string | null, isRead = true) => ({
  id,
  replaces,
  isRead,
});
const used = (...materials: Parameters<typeof usedMaterials>[0][number][]) =>
  usedMaterials(materials).map(({ id }) => id);

test("a new version counts once it is read, and the old one until then", () => {
  const old = version("old", null);
  expect(used(old, version("new", "old", false))).toEqual(["old"]);
  expect(used(old, version("new", "old"))).toEqual(["new"]);
});

test("of several versions the latest one that is read counts", () => {
  const [first, third] = [version("1", null), version("3", "2")];
  expect(used(first, version("2", "1", false), third)).toEqual(["3"]);
  expect(used(first, version("2", "1"), version("3", "2", false))).toEqual([
    "2",
  ]);
  expect(versionsBefore([first, version("2", "1"), third], "3")).toEqual([
    "2",
    "1",
  ]);
});

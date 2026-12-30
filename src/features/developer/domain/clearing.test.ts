import { expect, test } from "vitest";
import { CLEARABLE, hasStored, type StoredData } from "./clearing";

const nothing: StoredData = {
  files: [],
  prepared: false,
  briefed: false,
  learned: false,
  read: false,
};
const offered = (over: Partial<StoredData>) =>
  CLEARABLE.filter((what) => hasStored(what, { ...nothing, ...over }));

test("only what is there can be cleared, and each step includes the ones before", () => {
  expect(offered({})).toEqual(["record"]);
  expect(offered({ read: true })).toEqual(["reading", "record"]);
  expect(offered({ files: ["answers/outline/ab.json"] })).toEqual([
    "preparation",
    "reading",
    "record",
  ]);
  expect(offered({ prepared: true })).toEqual([
    "topics",
    "preparation",
    "reading",
    "record",
  ]);
  expect(offered({ briefed: true })).toEqual(CLEARABLE.slice(1));
  expect(offered({ learned: true })).toEqual([...CLEARABLE]);
});

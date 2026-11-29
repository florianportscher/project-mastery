import { describe, expect, it } from "vitest";
import { applyTestRun, parseTestRun, type Gh } from "./test-run";

const body = `Why.

## Try it
1. x

## Test run
Tutoring
Targets #419, #421
Targets #422
Watch for: a test with parts shows one field per part
Watch for: no free-text answer to a multi-part task

## Checked
ok`;

describe("parseTestRun", () => {
  it("reads the area, targets and watch lines", () => {
    expect(parseTestRun(body)).toEqual({
      area: "Tutoring",
      targets: [419, 421, 422],
      watches: [
        "a test with parts shows one field per part",
        "no free-text answer to a multi-part task",
      ],
    });
  });
  it("is undefined without a section or with None", () => {
    expect(parseTestRun("## Checked\nok")).toBeUndefined();
    expect(parseTestRun("## Test run\nNone\n")).toBeUndefined();
  });
});

type Issue = { labels: string[]; state: string; body: string };

function fake(issues: Record<number, Issue>, open?: number) {
  const calls: string[] = [];
  const gh: Gh = {
    prBody: () => "",
    issue: (n) => issues[n]!,
    addLabel: (n, l) => calls.push(`label ${n} ${l}`),
    comment: (n, b) => calls.push(`comment ${n} ${b}`),
    findOpenIssue: () => open,
    createIssue: (t, b) => {
      calls.push(`create ${t}\n${b}`);
      return 901;
    },
    setBody: (n, b) => calls.push(`body ${n}\n${b}`),
  };
  return { gh, calls };
}

describe("applyTestRun", () => {
  const run = parseTestRun(body)!;
  const obs: Issue = { labels: ["observation"], state: "OPEN", body: "" };

  it("labels open observations and opens the test run", () => {
    const { gh, calls } = fake({
      419: obs,
      421: obs,
      422: { labels: [], state: "OPEN", body: "" },
    });
    applyTestRun(gh, 462, run);
    expect(calls).toContain("label 419 to-test");
    expect(calls).toContain(
      "comment 421 Fix merged in #462; the next run on staging checks it.",
    );
    expect(calls.some((c) => c.includes(" 422 "))).toBe(false);
    expect(calls.at(-1)).toContain("create Test run: Tutoring");
    expect(calls.at(-1)).toContain("- Targets #419 (fix in #462)");
  });

  it("appends only new lines to the open test run", () => {
    const { gh, calls } = fake(
      {
        419: obs,
        421: obs,
        422: obs,
        50: {
          labels: [],
          state: "OPEN",
          body: "- Targets #419 (fix in #462)",
        },
      },
      50,
    );
    applyTestRun(gh, 462, run);
    const set = calls.find((c) => c.startsWith("body 50"))!;
    expect(set.match(/Targets #419/g)).toHaveLength(1);
    expect(set).toContain("- Targets #421 (fix in #462)");
  });
});

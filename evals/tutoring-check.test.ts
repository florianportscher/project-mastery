import { existsSync } from "node:fs";
import { describe, expect, test } from "vitest";
import {
  boxHash,
  confirmCommand,
  coveredFiles,
  fingerprint,
  readFingerprints,
  uncovered,
} from "./tutoring-check";

const file = (text: string) => [{ path: "a.ts", text }];
const PROMPT =
  "const PROMPT = `Check it.`;\nexport const settings = () => ({ instructions: PROMPT });\n";

describe("fingerprint", () => {
  test("comments and layout change nothing", () => {
    expect(
      fingerprint(
        file(
          "/** The prompt. */\nconst PROMPT =   `Check it.`; // tested\n\nexport const settings = () => ({\n  instructions: PROMPT,\n});\n",
        ),
      ),
    ).toBe(fingerprint(file(PROMPT)));
  });

  test("a changed prompt changes it", () => {
    expect(fingerprint(file(PROMPT.replace("Check", "Fix")))).not.toBe(
      fingerprint(file(PROMPT)),
    );
  });

  test("a line break inside a prompt changes it", () => {
    expect(fingerprint(file(PROMPT.replace("Check it", "Check\nit")))).not.toBe(
      fingerprint(file(PROMPT)),
    );
  });
});

describe("uncovered", () => {
  test("names a file no box lists and no list ignores", () => {
    expect(
      uncovered(["a.ts", "b.ts", "d.ts"], {
        boxes: { x: { sources: ["a.ts"], hash: null } },
        ignored: { "b.ts": "A reason." },
      }),
    ).toEqual(["d.ts"]);
  });
});

describe("How tutoring works", () => {
  const fingerprints = readFingerprints();

  test("every box is confirmed for its code as it is", () => {
    for (const [box, { sources, hash }] of Object.entries(fingerprints.boxes)) {
      for (const source of sources)
        expect(existsSync(source), source).toBe(true);
      expect(
        boxHash(sources),
        `The code of the box "${box}" changed. Check what the box says against it, then confirm it:\n  ${confirmCommand(box)}`,
      ).toBe(hash);
    }
  });

  test("every file of tutoring belongs to a box or is ignored with a reason", () => {
    expect(
      uncovered(coveredFiles(), fingerprints),
      `Add each file to a box's sources in evals/tutoring-fingerprints.json, or to "ignored" with a reason.`,
    ).toEqual([]);
    for (const reason of Object.values(fingerprints.ignored))
      expect(reason.trim()).not.toBe("");
  });
});

import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

/**
 * Keeps "How tutoring works" in the developer area true: each box lists
 * its source files in `evals/tutoring-fingerprints.json` with a hash of
 * them, and every file of tutoring belongs to a box or is ignored for a
 * reason. A box whose code changed is confirmed with `pnpm tutoring:confirm`,
 * which adds a change line or says its behaviour is unchanged.
 */

const FINGERPRINTS = "evals/tutoring-fingerprints.json";
const CHANGES = "src/features/dev-inspector/domain/tutoring-changes.json";

/** The folders whose files each belong to a box. */
const COVERED = [
  ...["plan", "chapters", "tasks", "session"].flatMap((feature) =>
    ["domain", "ai", "server", "workflows"].map(
      (folder) => `src/features/${feature}/${folder}`,
    ),
  ),
  "src/features/brief/ai",
  "src/features/usage/domain",
  "src/features/usage/server",
  "src/lib/ai",
];

export type Fingerprints = {
  boxes: Record<string, { sources: string[]; hash: string | null }>;
  /** Files no box describes, each with why. */
  ignored: Record<string, string>;
};

type Change = {
  box: string;
  date: string;
  text: string;
  pr: number | null;
};

const isTest = (path: string) =>
  /\.test\.tsx?$/.test(path) || /(^|[/-])testing\.ts$/.test(path);

/**
 * A file as the compiler prints it without comments, its whitespace and
 * trailing commas evened out: the printer keeps whether a list was written
 * on one line or several.
 */
function printed(path: string, text: string): string {
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest);
  const literals: string[] = [];
  const visit = (node: ts.Node) => {
    if (
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node)
    )
      literals.push(node.text);
    ts.forEachChild(node, visit);
  };
  visit(source);
  const code = ts
    .createPrinter({ removeComments: true })
    .printFile(source)
    .replaceAll(/\s+/g, " ")
    .replaceAll(/,(\s*[)\]}])/g, "$1");
  // Literal text as written: a prompt's line breaks are what the model reads.
  return `${code}\n${JSON.stringify(literals)}`;
}

/** The hash of what the files do, with their paths. */
export function fingerprint(
  files: ReadonlyArray<{ path: string; text: string }>,
): string {
  const hash = createHash("sha256");
  for (const file of files.toSorted((a, b) => a.path.localeCompare(b.path)))
    hash.update(`${file.path}\n${printed(file.path, file.text)}\n`);
  return hash.digest("hex").slice(0, 16);
}

export const readFingerprints = (): Fingerprints =>
  JSON.parse(readFileSync(FINGERPRINTS, "utf8")) as Fingerprints;

const readChanges = (): Change[] =>
  JSON.parse(readFileSync(CHANGES, "utf8")) as Change[];

const writeJson = (path: string, value: unknown) =>
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);

/** A box's hash as its source files are now. */
export function boxHash(sources: readonly string[]): string {
  return fingerprint(
    sources.map((path) => ({ path, text: readFileSync(path, "utf8") })),
  );
}

/** Every non-test file of the covered folders. */
export function coveredFiles(): string[] {
  return COVERED.filter((folder) => existsSync(folder))
    .flatMap((folder) =>
      readdirSync(folder, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile() && /\.tsx?$/.test(entry.name))
        .map((entry) => join(entry.parentPath, entry.name))
        .filter((path) => !isTest(path)),
    )
    .toSorted();
}

/** The files that belong to no box and are not ignored. */
export function uncovered(
  files: readonly string[],
  fingerprints: Fingerprints,
): string[] {
  const known = new Set([
    ...Object.values(fingerprints.boxes).flatMap((box) => box.sources),
    ...Object.keys(fingerprints.ignored),
  ]);
  return files.filter((file) => !known.has(file));
}

/** The command that confirms a box, as the failing check prints it. */
export const confirmCommand = (box: string) =>
  `pnpm tutoring:confirm ${box} "<what a Student or developer sees changed, one sentence>" [--pr <number>]\n  or, when it does the same as before: pnpm tutoring:confirm ${box} --unchanged`;

/**
 * Takes a box's code as it is now: stores its hash and, unless its
 * behaviour is unchanged, a change line dated today.
 */
export function confirmBox(
  box: string,
  change: { text: string; pr: number | null } | "unchanged",
  today: string,
): void {
  const fingerprints = readFingerprints();
  const entry = fingerprints.boxes[box];
  if (!entry)
    throw new Error(
      `No box "${box}" in ${FINGERPRINTS}. Boxes: ${Object.keys(fingerprints.boxes).join(", ")}.`,
    );
  entry.hash = boxHash(entry.sources);
  writeJson(FINGERPRINTS, fingerprints);
  if (change === "unchanged") return;
  writeJson(CHANGES, [
    { box, date: today, text: change.text, pr: change.pr },
    ...readChanges(),
  ]);
}

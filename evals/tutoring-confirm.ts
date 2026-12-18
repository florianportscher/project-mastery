import { confirmBox, confirmCommand } from "./tutoring-check";

/**
 * `pnpm tutoring:confirm <box> "<what changed>" [--pr <n>]` or
 * `pnpm tutoring:confirm <box> --unchanged`: confirms one box of "How
 * tutoring works" after its code changed (evals/tutoring-check.ts).
 */
const [box, ...rest] = process.argv.slice(2);
let pr: number | null = null;
let unchanged = false;
const words: string[] = [];
for (let i = 0; i < rest.length; i += 1) {
  if (rest[i] === "--pr") pr = Number(rest[++i]);
  else if (rest[i] === "--unchanged") unchanged = true;
  else words.push(rest[i]!);
}
const text = words.join(" ").trim();

if (
  !box ||
  box.startsWith("--") ||
  (unchanged ? text !== "" || pr !== null : text === "") ||
  (pr !== null && !Number.isInteger(pr))
) {
  console.error(`Usage: ${confirmCommand(box ?? "<box>")}`);
  process.exit(1);
}

const today = new Date().toLocaleDateString("en-CA");
confirmBox(box, unchanged ? "unchanged" : { text, pr }, today);
console.log(
  unchanged
    ? `Confirmed ${box}: behaviour unchanged.`
    : `Confirmed ${box}, with the change line "${text}".`,
);

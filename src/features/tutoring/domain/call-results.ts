import { problemsOf, wordCount } from "@/features/tutoring/domain/chapter";
import { block, fields, isNone } from "@/features/tutoring/domain/marked-text";
import type { TimedCall } from "@/features/tutoring/domain/moments";
import { sentHeadings } from "@/lib/ai/prompt-headings";
import { counted, type StoryCall } from "@/lib/run-story";

/** What the calls of a session were sent and gave, in a few words. */

const taskText = (answer: string) => {
  const source = block(answer, "SOURCE");
  if (!block(answer, "TASK")) return null;
  return isNone(source)
    ? "a task of its own"
    : `a task from ${source.split("\n")[0]}`;
};
/** Only the word: what a model writes after it can tell the solution. */
const verdictText = (answer: string) =>
  fields(block(answer, "VERDICT"), ["verdict", "place"])
    .verdict?.match(/^\W*(correct|wrong|unclear|complete|false|gap)\b/i)?.[1]
    ?.toLowerCase();
const problemsText = (answer: string) => {
  const problems = problemsOf(answer);
  const serious = problems.filter((problem) => problem.serious).length;
  return `${counted(problems.length, "problem")}${problems.length > 0 ? `, ${serious} serious` : ""}`;
};

/** Null when an answer lacks what it should have. */
const TEXTS: Record<string, (answer: string) => string | null | undefined> = {
  try_task: taskText,
  next_task: taskText,
  solve: (answer) =>
    isNone(block(answer, "FLAW"))
      ? block(answer, "RESULT") && "a solution"
      : "a flaw in the task",
  check_answer: verdictText,
  check_explanation: verdictText,
  chapter_sources: (answer) => {
    const lines = block(answer, "USE").split("\n").filter(Boolean);
    return lines.length > 0
      ? `${counted(lines.length, "pick")} from the materials`
      : null;
  },
  chapter_reader: problemsText,
  chapter_facts: problemsText,
  chapter_correct: (answer) => {
    const decisions = answer.match(/^\W*decision\W+(repair|keep)/gim) ?? [];
    const repairs = decisions.filter((line) => /repair/i.test(line)).length;
    return decisions.length > 0
      ? `${counted(repairs, "repair")} for ${counted(decisions.length, "problem")}`
      : null;
  },
  chapter_passage: (answer) => {
    const decision = block(answer, "DECISION");
    if (!decision) return null;
    return /^\W*keep/i.test(decision) ? "it stays" : "a new passage";
  },
};

const short = (text: string) =>
  text.length > 80 ? `${text.slice(0, 80)}…` : text;

/** What came out; of an answer without a form of its own, how long it is. */
function gave({ task, answer, tools, finishedAt }: TimedCall): string {
  if (finishedAt === null) return "not finished";
  if (tools.length > 0) return `asked for ${[...new Set(tools)].join(", ")}`;
  if (typeof answer !== "string" || !answer.trim()) return "nothing usable";
  return short(TEXTS[task]?.(answer) || counted(wordCount(answer), "word"));
}

export const storyCall = (call: TimedCall): StoryCall => ({
  id: call.id,
  about:
    call.sent === ""
      ? "no longer in the record"
      : `sent: ${sentHeadings(call.sent).join(" · ") || "one text"}`,
  gave: call.sent === "" ? "no longer in the record" : gave(call),
  reused: false,
});

/** What a step gave in a run: what its calls did that asked for no tool. */
export function stepGave(calls: readonly TimedCall[]): string | null {
  const ended = calls.filter(({ tools }) => tools.length === 0);
  if (ended.length === 0) return calls[0] ? gave(calls.at(-1)!) : null;
  const all = ended.map((call) => storyCall(call).gave);
  return all.length <= 4
    ? all.join(", then ")
    : `${counted(all.length, "answer")}, the last one: ${all.at(-1)}`;
}

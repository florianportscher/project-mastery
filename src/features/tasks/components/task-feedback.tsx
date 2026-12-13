import { Markdown } from "@/components/markdown";
import type { JudgedStep } from "@/features/tasks/domain/verdicts";

const LABELS = {
  right: "Right",
  slip: "A slip, counts as right",
  wrong: "Not right",
  open: "Not shown",
} as const;

/**
 * The feedback on an answer: for each step what is right, and the first
 * mistake named, never the solution.
 */
export function TaskFeedback({
  title,
  lines,
}: {
  title: string;
  lines: JudgedStep[];
}) {
  const steps = lines
    .filter((line) => line.step !== null)
    .toSorted((a, b) => a.step! - b.step!);
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h2 className="text-sm font-semibold">{title}</h2>
      <ol className="flex flex-col gap-2">
        {steps.map((line) => (
          <li
            key={line.step}
            className="flex flex-col gap-1 rounded-md border px-3 py-2 text-sm"
          >
            <span className="font-medium">
              Step {line.step! + 1}: {LABELS[line.judgement]}
            </span>
            {line.reason && (
              <span className="text-muted-foreground">
                <Markdown>{line.reason}</Markdown>
              </span>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

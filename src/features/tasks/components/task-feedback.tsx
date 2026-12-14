import { Markdown } from "@/components/markdown";
import {
  feedbackByPart,
  STEP_LABELS,
} from "@/features/tasks/domain/feedback-parts";
import type { JudgedStep } from "@/features/tasks/domain/verdicts";

/**
 * The feedback on an answer ordered by the task's parts ("a) Right",
 * "b) Missing"), each with its reason, never the solution.
 */
export function TaskFeedback({
  title,
  parts,
  lines,
}: {
  title: string;
  parts: Array<string | null>;
  lines: JudgedStep[];
}) {
  const groups = feedbackByPart(parts, lines);
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h2 className="text-sm font-semibold">{title}</h2>
      <ul className="flex flex-col gap-2">
        {groups.map((group) => (
          <li
            key={group.lines[0]!.step}
            className="flex flex-col gap-1 rounded-md border px-3 py-2 text-sm"
          >
            {group.lines.map((line, index) => (
              <div key={line.step} className="flex flex-col gap-1">
                <span className="font-medium">
                  {index === 0 && group.part ? `${group.part} ` : ""}
                  {STEP_LABELS[line.judgement]}
                </span>
                {line.reason && (
                  <div className="text-muted-foreground">
                    <Markdown>{line.reason}</Markdown>
                  </div>
                )}
              </div>
            ))}
          </li>
        ))}
      </ul>
    </section>
  );
}

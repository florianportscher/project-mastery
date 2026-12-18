import { CheckIcon, CircleHelpIcon, XIcon } from "lucide-react";
import { Markdown } from "@/components/markdown";
import {
  feedbackByPart,
  STEP_LABELS,
} from "@/features/tasks/domain/feedback-parts";
import type {
  JudgedStep,
  StepJudgement,
} from "@/features/tasks/domain/verdicts";

/** Colour and icon of each judgement, readable in light and dark. */
const LOOK: Record<StepJudgement, { icon: typeof CheckIcon; text: string }> = {
  right: {
    icon: CheckIcon,
    text: "text-emerald-800 dark:text-emerald-300",
  },
  slip: {
    icon: CheckIcon,
    text: "text-emerald-800 dark:text-emerald-300",
  },
  wrong: { icon: XIcon, text: "text-red-800 dark:text-red-300" },
  open: {
    icon: CircleHelpIcon,
    text: "text-amber-800 dark:text-amber-300",
  },
};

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
            className="flex flex-col gap-2 rounded-lg border bg-card px-3 py-2 text-sm"
          >
            {group.lines.map((line, index) => {
              const { icon: Icon, text } = LOOK[line.judgement];
              return (
                <div key={line.step} className="flex flex-col gap-1">
                  <span
                    className={`flex items-center gap-1.5 font-medium ${text}`}
                  >
                    <Icon aria-hidden className="size-4 shrink-0" />
                    {index === 0 && group.part ? `${group.part} ` : ""}
                    {STEP_LABELS[line.judgement]}
                  </span>
                  {line.reason && (
                    <div className="text-muted-foreground">
                      <Markdown>{line.reason}</Markdown>
                    </div>
                  )}
                </div>
              );
            })}
          </li>
        ))}
      </ul>
    </section>
  );
}

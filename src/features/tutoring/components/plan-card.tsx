import type { ReactNode } from "react";
import type { PlanView } from "@/features/tutoring/types";

const dateFormat = new Intl.DateTimeFormat("en", {
  dateStyle: "long",
  timeZone: "UTC",
});

/** The plan's facts. What happens to each topic stands in the topic list. */
export function PlanCard({
  plan: { examDate, hoursPerWeek, goal, kept, notRelevant, exercises },
  action,
}: {
  plan: PlanView;
  action: ReactNode;
}) {
  const facts = [
    [
      "Exam",
      examDate ? dateFormat.format(new Date(examDate)) : "Not known yet",
    ],
    ["Time", hoursPerWeek ? `${hoursPerWeek} hours a week` : "Not known yet"],
    ["Goal", goal || "Not known yet"],
    ["Kept for the end", kept.join(", ") || "Nothing"],
    ...(notRelevant.length > 0
      ? [["Not relevant", notRelevant.join(", ")]]
      : []),
    ...(exercises.length > 0
      ? [
          [
            "Exercises count",
            exercises
              .map(({ name, count, counts }) => `${name} (${count}): ${counts}`)
              .join("\n"),
          ],
        ]
      : []),
  ];
  return (
    <section
      aria-label="Your plan"
      className="flex flex-col gap-4 rounded-xl border bg-card p-4"
    >
      <h2 className="font-medium">Your plan</h2>
      <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
        {facts.map(([name, value]) => (
          <div key={name} className="flex min-w-0 flex-col">
            <dt className="text-xs text-muted-foreground">{name}</dt>
            <dd className="break-words whitespace-pre-line">{value}</dd>
          </div>
        ))}
      </dl>
      {action && <div>{action}</div>}
    </section>
  );
}

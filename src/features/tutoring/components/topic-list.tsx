import { Markdown } from "@/components/markdown";
import { Badge } from "@/components/ui/badge";
import type { TopicItem } from "@/features/tutoring/types";
import { cn } from "@/lib/utils";

const WEIGHT_TEXT: Record<string, string> = {
  high: "Important for the exam",
  medium: "Matters for the exam",
  low: "Counts little in the exam",
};

/** The topics in the order they are taught, with what the plan does to them. */
export function TopicList({ topics }: { topics: TopicItem[] }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-medium">
        {topics.length === 1 ? "1 topic" : `${topics.length} topics`}
      </h2>
      <ol
        aria-label="Topics"
        className="flex flex-col divide-y rounded-xl border bg-card"
      >
        {topics.map((topic, index) => (
          <li
            key={topic.id}
            className={cn(
              "flex gap-3 px-4 py-3",
              topic.mode === "left out" && "opacity-60",
            )}
          >
            <span className="w-6 shrink-0 text-sm text-muted-foreground tabular-nums">
              {index + 1}
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <Line className="font-medium">{topic.title}</Line>
              <Line className="text-sm text-muted-foreground">
                {topic.question}
              </Line>
              <span className="text-xs text-muted-foreground">
                {topic.examShare > 0
                  ? `${topic.examShare}% of the points in your old exams`
                  : WEIGHT_TEXT[topic.weight]}
              </span>
            </div>
            {!topic.hasMaterial && (
              <Badge variant="outline">no material yet</Badge>
            )}
            {topic.mode && topic.mode !== "in depth" && (
              <Badge variant="secondary">{topic.mode}</Badge>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

/** One line of the map with its formulas; "1. Mean" is no list. */
function Line({
  children,
  className,
}: {
  children: string;
  className: string;
}) {
  return (
    <Markdown className={cn("h-auto break-words", className)}>
      {children.replace(/^(\d+)([.)])(?=\s)/, "$1\\$2")}
    </Markdown>
  );
}

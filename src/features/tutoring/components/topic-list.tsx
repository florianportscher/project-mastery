import { CheckIcon } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Line } from "@/features/tutoring/components/line";
import type { TopicItem } from "@/features/tutoring/types";
import { cn } from "@/lib/utils";

const WEIGHT_TEXT: Record<string, string> = {
  high: "Important for the exam",
  medium: "Matters for the exam",
  low: "Counts little in the exam",
};

const STEP_TEXT = {
  try: { text: "begun", isDone: false },
  chapter: { text: "begun", isDone: false },
  read: { text: "read", isDone: true },
  solved: { text: "solved", isDone: true },
};

/** The topics in the order they are taught, with what the plan does to them. */
export function TopicList({
  topics,
  hrefOf,
}: {
  topics: TopicItem[];
  hrefOf: (topicId: string) => string;
}) {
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
              <Link
                href={hrefOf(topic.id)}
                className="rounded-sm underline-offset-4 hover:underline"
              >
                <Line className="font-medium">{topic.title}</Line>
              </Link>
              <Line className="text-sm text-muted-foreground">
                {topic.question}
              </Line>
              <span className="text-xs text-muted-foreground">
                {topic.examShare > 0
                  ? `${topic.examShare}% of the points in your old exams`
                  : WEIGHT_TEXT[topic.weight]}
              </span>
            </div>
            {topic.step && (
              <Badge
                variant={STEP_TEXT[topic.step].isDone ? "default" : "outline"}
              >
                {STEP_TEXT[topic.step].isDone && <CheckIcon />}
                {STEP_TEXT[topic.step].text}
              </Badge>
            )}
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

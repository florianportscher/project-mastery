import { CheckIcon } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { topicPath } from "@/features/courses";
import { ChangeTopics } from "@/features/tutoring/components/change-topics";
import { Line } from "@/features/tutoring/components/line";
import type { StudyState, TopicItem } from "@/features/tutoring/types";
import { cn } from "@/lib/utils";

const STEP_TEXT = {
  try: { text: "begun", isDone: false },
  chapter: { text: "begun", isDone: false },
  read: { text: "read", isDone: true },
  helped: { text: "solved with help", isDone: false },
  solved: { text: "solved", isDone: true },
};

/** The topics by lecture, in the order they are taught, with their plan. */
export function TopicList({
  courseId,
  canChange,
  sections,
  uncovered,
  hasOldExam,
}: Pick<StudyState, "sections" | "uncovered" | "hasOldExam"> & {
  courseId: string;
  /** Whether nothing else changes the topics right now. */
  canChange: boolean;
}) {
  const topics = sections.flatMap((section) => section.topics);
  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 className="font-medium">
          {topics.length === 1 ? "1 topic" : `${topics.length} topics`}
        </h2>
        {!hasOldExam && (
          <p className="text-sm text-muted-foreground">
            There is no old exam in your materials, so the app can&apos;t tell
            what counts most.
          </p>
        )}
      </div>
      <ol aria-label="Topics" className="flex flex-col gap-4">
        {sections.map(({ id, title, file, examShare, topics: own }) => (
          <li key={id} className="flex flex-col gap-2">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h3 className="min-w-0">
                <Line className="text-sm font-medium">{title}</Line>
              </h3>
              {file === "announced" && (
                <>
                  <Badge variant="outline">no material yet</Badge>
                  {examShare > 0 && (
                    <span className="text-xs text-muted-foreground">
                      {shareText(examShare)}
                    </span>
                  )}
                </>
              )}
              {file === "deleted" && (
                <Badge variant="outline">file deleted</Badge>
              )}
              {typeof file === "object" && (
                <>
                  {file.name !== title && (
                    <span className="min-w-0 text-xs break-words text-muted-foreground">
                      {file.name}
                    </span>
                  )}
                  {canChange && (
                    <ChangeTopics courseId={courseId} section={{ id, title }} />
                  )}
                </>
              )}
            </div>
            {own.length > 0 && (
              <ol className="flex flex-col divide-y rounded-xl border bg-card">
                {own.map((topic) => (
                  <TopicEntry
                    key={topic.id}
                    topic={topic}
                    number={topics.indexOf(topic) + 1}
                    href={topicPath(courseId, topic.id)}
                  />
                ))}
              </ol>
            )}
          </li>
        ))}
      </ol>
      {uncovered.count > 0 && (
        <p className="text-sm text-muted-foreground">
          {uncovered.count === 1
            ? "1 question of your old exams is"
            : `${uncovered.count} questions of your old exams are`}{" "}
          not covered by your materials
          {uncovered.examShare >= 1 &&
            ` (${Math.round(uncovered.examShare)}% of the points)`}
          .
        </p>
      )}
    </section>
  );
}

const shareText = (share: number) =>
  share === 0
    ? "Not asked in your old exams"
    : `${share < 1 ? "Less than 1" : Math.round(share)}% of the points in your old exams`;

function TopicEntry({
  topic,
  number,
  href,
}: {
  topic: TopicItem;
  number: number;
  href: string;
}) {
  return (
    <li
      className={cn(
        "flex gap-3 px-4 py-3",
        topic.mode === "left out" && "opacity-60",
      )}
    >
      <span className="w-6 shrink-0 text-sm text-muted-foreground tabular-nums">
        {number}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <Link
          href={href}
          className="rounded-sm underline-offset-4 hover:underline"
        >
          <Line className="font-medium">{topic.title}</Line>
        </Link>
        <Line className="text-sm text-muted-foreground">{topic.question}</Line>
        {topic.examShare !== null && (
          <span className="text-xs text-muted-foreground">
            {shareText(topic.examShare)}
          </span>
        )}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-start sm:gap-3">
        {topic.hasNewMaterial && (
          <Badge variant="secondary">new material</Badge>
        )}
        {topic.step && (
          <Badge variant={STEP_TEXT[topic.step].isDone ? "default" : "outline"}>
            {STEP_TEXT[topic.step].isDone && <CheckIcon />}
            {STEP_TEXT[topic.step].text}
          </Badge>
        )}
        {topic.mode && topic.mode !== "in depth" && (
          <Badge variant="secondary">{topic.mode}</Badge>
        )}
      </div>
    </li>
  );
}

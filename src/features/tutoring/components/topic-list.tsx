import { CheckIcon } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { topicPath } from "@/features/courses";
import { ChangeTopics } from "@/features/tutoring/components/change-topics";
import { Line } from "@/features/tutoring/components/line";
import type { Asked } from "@/features/tutoring/domain/relevance";
import type { StudyState, TopicItem } from "@/features/tutoring/types";
import { cn } from "@/lib/utils";

const STEP_TEXT = {
  try: { text: "begun", isDone: false },
  chapter: { text: "begun", isDone: false },
  explain: { text: "begun", isDone: false },
  practise: { text: "begun", isDone: false },
  read: { text: "read", isDone: false },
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
            There is no old exam in your materials, so the app can only guess
            what counts most.
          </p>
        )}
      </div>
      <ol aria-label="Topics" className="flex flex-col gap-4">
        {sections.map(({ id, title, file, asked, topics: own }) => (
          <li key={id} className="flex flex-col gap-2">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h3 className="min-w-0">
                <Line className="text-sm font-medium">{title}</Line>
              </h3>
              {file === "announced" && (
                <>
                  <Badge variant="outline">no material yet</Badge>
                  <AskedLine asked={asked} />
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
      {uncovered > 0 && (
        <p className="text-sm text-muted-foreground">
          {uncovered === 1
            ? "1 question of your old exams is"
            : `${uncovered} questions of your old exams are`}{" "}
          not covered by your materials.
        </p>
      )}
    </section>
  );
}

/** Such as "In 3 of 4 old exams · 5 exercises · 2 small ones". */
function AskedLine({ asked }: { asked: Asked | null }) {
  if (!asked) return null;
  const { exams, ofExams, exercises, small } = asked;
  const inExams =
    exams > 0
      ? `In ${examsText(asked)}`
      : `Not in the old ${ofExams === 1 ? "exam" : "exams"}`;
  const parts = [
    ofExams > 0 && inExams,
    exercises > 0 &&
      (exercises === 1 ? "1 exercise" : `${exercises} exercises`),
    small > 0 && smallText(small, exercises > 0),
  ].filter(Boolean);
  if (parts.length === 0) return null;
  return (
    <span className="text-xs text-muted-foreground">{parts.join(" · ")}</span>
  );
}

/** Such as "3 of 4 old exams". */
const examsText = ({ exams, ofExams }: Asked) =>
  ofExams === 1 ? "the old exam" : `${exams} of ${ofExams} old exams`;

/**
 * Such as "Foundation for 5 topics · what builds on it is in 3 of 3 old
 * exams": a topic that is hardly asked by itself can carry the ones that are.
 */
function FoundationLine({ foundation }: Pick<TopicItem, "foundation">) {
  if (!foundation) return null;
  const { topics, asked } = foundation;
  return (
    <span className="text-xs">
      Foundation for {topics === 1 ? "1 topic" : `${topics} topics`}
      {asked.exams > 0 && ` · what builds on it is in ${examsText(asked)}`}
    </span>
  );
}

/** Quick checks and the like, which must not look like real exercises. */
const smallText = (count: number, isAfterOthers: boolean) => {
  const [one, many] = isAfterOthers
    ? ["one", "ones"]
    : ["exercise", "exercises"];
  return `${count} small ${count === 1 ? one : many}`;
};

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
        <AskedLine asked={topic.asked} />
        <FoundationLine foundation={topic.foundation} />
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

import Link from "next/link";
import type { ReactNode } from "react";
import { Covered } from "@/components/covered";
import { Markdown } from "@/components/markdown";
import { PageFrame } from "@/components/page-frame";
import { UncoverSwitch } from "@/components/uncover-switch";
import { BackLink } from "@/features/developer/components/back-link";
import { PageLink } from "@/features/developer/components/page-link";
import { Section } from "@/features/developer/components/section";
import { Value } from "@/features/developer/components/value";
import { title } from "@/features/developer/domain/event-text";
import type { RunTopics } from "@/features/developer/types";
import { callPath, runTopicsPath } from "@/lib/developer-paths";
import { counted } from "@/lib/run-story";

const LIST = "flex flex-col divide-y rounded-xl border bg-card text-sm";

/** One topic with its passages and questions, and the AI calls behind it. */
export function TopicView({
  topics: { runId, map, materials },
  topicId,
}: {
  topics: RunTopics;
  topicId: string;
}) {
  const topic = map.topics.find(({ id }) => id === topicId)!;
  const namesOf = (is: (other: typeof topic) => boolean) =>
    map.topics.filter(is).map(({ id, title: name }) => `${id} ${name}`);
  const rows = materials.flatMap((material) =>
    material.parts.flatMap(({ part, rows }) =>
      rows.map((row) => ({ material, part, row })),
    ),
  );
  const taught = rows.filter(
    ({ row }) => row.kind === "topic" && row.topic.id === topic.id,
  );
  const questions = rows.flatMap(({ row, ...where }) =>
    row.kind === "question" && row.topic?.id === topic.id
      ? [{ ...where, row, question: row.question }]
      : [],
  );
  const where = ({ material, part, row }: (typeof rows)[number]) => (
    <span className="text-muted-foreground">
      {part.title === material.name
        ? material.name
        : `${material.name}, ${part.title}`}
      ,{" "}
      <PageLink
        materialId={material.materialId}
        name={material.name}
        from={row.place.pageFrom}
        to={row.place.pageTo}
      />
    </span>
  );
  return (
    <PageFrame
      variant="wide"
      eyebrow={<BackLink href={runTopicsPath(runId)} label="Topics" />}
      title={`${topic.id} ${topic.title}`}
      description="What this topic holds, and the AI calls it came from."
      actions={<UncoverSwitch />}
    >
      <Section
        title="The topic"
        description="The student sees the title and the question. The terms help to find the questions that test it."
      >
        <div className="rounded-xl border bg-card p-4 text-sm">
          <Value
            value={{
              question: topic.question,
              terms: topic.terms,
              "builds on": namesOf(({ id }) => topic.needs.includes(id)),
              "needed by": namesOf(({ needs }) => needs.includes(topic.id)),
            }}
          />
        </div>
      </Section>
      <Section
        title="Its passages"
        description="Exactly what the tutor gets for this topic, as the app read it from the file."
      >
        <ul aria-label="Passages" className={LIST}>
          {taught.map((line) => (
            <Line
              key={`${line.part.id} ${line.row.place.from}`}
              calls={[
                ["The call that divided this part", line.part.calls.cut_topics],
                ["The call that found this part", line.part.calls.find_parts],
              ]}
            >
              {where(line)}
              <details className="min-w-0">
                <summary className="cursor-pointer">
                  {counted(line.row.passages.length, "passage")}
                </summary>
                <div className="flex flex-col gap-3 py-2">
                  {line.row.passages.map(({ id, label, markdown }) => {
                    const text = <Markdown>{markdown}</Markdown>;
                    return ["exercise", "solution"].includes(label) ? (
                      <Covered key={id} what={title(label)}>
                        {text}
                      </Covered>
                    ) : (
                      <div key={id}>{text}</div>
                    );
                  })}
                </div>
              </details>
            </Line>
          ))}
        </ul>
        {map.calls.join_parts?.map((call) => (
          <CallLink key={call} call={call}>
            The call that put all topics in order and joined equal ones
          </CallLink>
        ))}
      </Section>
      {questions.length > 0 && (
        <Section
          title="Its questions"
          description="The questions of exercises and old exams that test this topic."
        >
          <ul aria-label="Questions" className={LIST}>
            {questions.map((line) => (
              <Line
                key={line.question.id}
                calls={[
                  ["The call that listed it", line.part.calls.list_tasks],
                  ["The call that placed it", line.part.calls.place_questions],
                ]}
              >
                {where(line)}
                <Covered what="What it asks">
                  <p className="break-words">
                    <span className="font-medium">{line.question.label}</span>:{" "}
                    {line.question.asks}
                  </p>
                  <p className="text-muted-foreground">
                    {[
                      line.question.points === null
                        ? "no points printed"
                        : counted(line.question.points, "point"),
                      line.question.solutions.length > 0
                        ? "with a printed solution"
                        : "without a printed solution",
                    ].join(", ")}
                  </p>
                </Covered>
              </Line>
            ))}
          </ul>
        </Section>
      )}
    </PageFrame>
  );
}

function Line({
  calls,
  children,
}: {
  calls: Array<[string, string[] | undefined]>;
  children: ReactNode;
}) {
  return (
    <li className="flex flex-col gap-x-4 gap-y-1 px-4 py-2.5 sm:flex-row">
      <div className="flex min-w-0 flex-1 flex-col gap-1 break-words">
        {children}
      </div>
      <div className="flex shrink-0 flex-col gap-1 sm:items-end">
        {calls.flatMap(([name, ids = []]) =>
          ids.map((id, index) => (
            <CallLink key={id} call={id}>
              {ids.length > 1 ? `${name} (${index + 1})` : name}
            </CallLink>
          )),
        )}
      </div>
    </li>
  );
}

function CallLink({ call, children }: { call: string; children: ReactNode }) {
  return (
    <Link
      href={callPath(call)}
      className="text-sm text-muted-foreground underline underline-offset-4"
    >
      {children}
    </Link>
  );
}

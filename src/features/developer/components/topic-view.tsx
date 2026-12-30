import Link from "next/link";
import type { ReactNode } from "react";
import { Covered } from "@/components/covered";
import { PageFrame } from "@/components/page-frame";
import { UncoverSwitch } from "@/components/uncover-switch";
import { BackLink } from "@/features/developer/components/back-link";
import { PageLink } from "@/features/developer/components/page-link";
import { Section } from "@/features/developer/components/section";
import { Value } from "@/features/developer/components/value";
import type { TopicStory } from "@/features/developer/types";
import { callPath, runTopicsPath } from "@/lib/developer-paths";

const LIST = "flex flex-col divide-y rounded-xl border bg-card text-sm";

/** One topic and where it came from, back to the AI calls that shaped it. */
export function TopicView({
  story: { runId, topic, topics, materials, origin },
}: {
  story: TopicStory;
}) {
  const nameOf = new Map(topics.map(({ id, title }) => [id, title]));
  const lines = materials.flatMap((material) =>
    material.entries.map(({ entry }) => ({ material, entry })),
  );
  return (
    <PageFrame
      variant="wide"
      eyebrow={<BackLink href={runTopicsPath(runId)} label="Topics" />}
      title={`${topic.id} ${topic.title}`}
      description="Where this topic came from, from the finished topic back to the pages."
      actions={<UncoverSwitch />}
    >
      <Section
        title="The finished topic"
        description="What the student sees is the title and the question. The rest is for the calls that teach it."
      >
        <div className="rounded-xl border bg-card p-4 text-sm">
          <Value
            value={{
              question: topic.question,
              "what the student can do afterwards": topic.ability,
              "confused with": topic.confusedWith,
              weight: topic.weight,
              "builds on": topic.buildsOn,
            }}
            names={Object.fromEntries(nameOf)}
          />
        </div>
      </Section>
      <Section
        title="Joined from these drafts"
        description="Each lecture was first turned into draft topics. Then one call put the drafts of all lectures in order and merged some."
      >
        <ul aria-label="Drafts" className={LIST}>
          {origin.drafts.map((draft) => (
            <Line
              key={`${draft.call} ${draft.key} ${draft.title}`}
              call={draft.call}
              label="The call that made it"
            >
              {draft.key ? `Draft ${draft.key}` : "Draft"}: {draft.title} (
              {draft.sections.join(", ") || "without a section"})
            </Line>
          ))}
          {origin.joins.map((join) => (
            <Line
              key={join.merged.map(({ key }) => key).join()}
              call={join.call}
              label="The call that joined"
            >
              {join.merged.length > 1
                ? `Merged: ${join.merged.map(({ key, title }) => `${key} ${title}`).join(" + ")}`
                : "Not merged with another draft"}
              . Weight at first: {join.weight}.
              {join.weight !== topic.weight &&
                ` Our code made it ${topic.weight}, by the points of the old exams.`}
              {join.undone && " Our code took this merge apart again."}
            </Line>
          ))}
          {origin.madeBy && (
            <Line call={origin.madeBy} label="The call that made it">
              Made later, for questions that no topic answered.
            </Line>
          )}
          {origin.drafts.length === 0 && !origin.madeBy && (
            <li className="px-4 py-2.5 text-muted-foreground">
              The record doesn&apos;t say.
            </li>
          )}
        </ul>
      </Section>
      {topic.sections.length > 0 && (
        <Section
          title="Its sections"
          description="What the first step found on the pages. The calls above saw only this, not the pages."
        >
          <ul aria-label="Sections" className={LIST}>
            {lines
              .filter(({ entry }) => topic.sections.includes(entry.id))
              .map(({ material, entry }) => (
                <Line
                  key={entry.id}
                  call={origin.listedBy[entry.id]}
                  label="The call that listed it"
                  placedBy={origin.placedBy[entry.id]}
                >
                  <span className="text-muted-foreground">
                    {entry.id} · {material.name},{" "}
                    <PageLink
                      materialId={material.materialId}
                      name={material.name}
                      from={entry.pageFrom}
                      to={entry.pageTo}
                    />
                  </span>
                  {entry.kind === "solution" ? (
                    <Covered what="Solution">
                      <Titled title={entry.title} text={entry.about} />
                    </Covered>
                  ) : (
                    <Titled title={entry.title} text={entry.about} />
                  )}
                </Line>
              ))}
          </ul>
        </Section>
      )}
      {topic.tasks.length > 0 && (
        <Section
          title="Its tasks"
          description="The questions of exercises and old exams that test this topic."
        >
          <ul aria-label="Tasks" className={LIST}>
            {topic.tasks.map((id) => {
              const [task, part] = id.split(".");
              const line = lines.find(({ entry }) => entry.id === task);
              return (
                <Line
                  key={id}
                  call={origin.placedBy[id]}
                  label="The call that placed it"
                >
                  <span className="text-muted-foreground">
                    {id} · {line?.material.name}
                  </span>
                  <Covered what="What it asks">
                    <Titled
                      title={line?.entry.title}
                      text={
                        part
                          ? line?.entry.parts[Number(part) - 1]?.asks
                          : line?.entry.about
                      }
                    />
                  </Covered>
                </Line>
              );
            })}
          </ul>
        </Section>
      )}
    </PageFrame>
  );
}

function Titled({
  title,
  text,
}: {
  title: string | undefined;
  text: string | undefined;
}) {
  return (
    <>
      <p className="font-medium">{title}</p>
      <div className="text-muted-foreground">
        <Value value={text} />
      </div>
    </>
  );
}

function Line({
  call,
  label,
  placedBy,
  children,
}: {
  call: string | undefined;
  label: string;
  /** A later call that put it into this topic. */
  placedBy?: string;
  children: ReactNode;
}) {
  const links = [
    [call, label],
    [placedBy, "The call that placed it here"],
  ] as const;
  return (
    <li className="flex flex-col gap-x-4 gap-y-1 px-4 py-2.5 sm:flex-row">
      <div className="min-w-0 flex-1 break-words">{children}</div>
      <div className="flex shrink-0 flex-col gap-1 sm:items-end">
        {links.map(
          ([id, name]) =>
            id && (
              <Link
                key={name}
                href={callPath(id)}
                className="text-muted-foreground underline underline-offset-4"
              >
                {name}
              </Link>
            ),
        )}
      </div>
    </li>
  );
}

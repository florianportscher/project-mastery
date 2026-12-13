import { ArrowLeftIcon, ArrowRightIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { PageHeader } from "@/components/page-header";
import { topicPath } from "@/features/knowledge-map/domain/map-paths";
import { restrictMapToTopic } from "@/features/knowledge-map/domain/topic-map";
import type {
  KnowledgeMapView,
  MapTopic,
  MapTopicDetail,
} from "@/features/knowledge-map/types";
import { KnowledgeMap } from "./knowledge-map";

/**
 * A Topic's page: its name, its central question as subtitle (the Topic it
 * sits in without one), the Topics inside it, "Builds on" (its
 * anchors, each linking to the Topic that holds it, or plain text without
 * one), "What you'll learn" (its own KCs in teaching order), its Reading
 * sections and the Topics before and after it. Below sits the KC graph
 * restricted to its own KCs and anchors. A Topic without KCs of its own
 * shows only its place in the tree and the Topics inside it. `topics` is the
 * whole Topic tree in tree order; `map` and `details` are what
 * `KnowledgeMap` takes.
 */
export function TopicDetail({
  courseId,
  topic,
  topics,
  map,
  details = false,
  levels = {},
}: {
  courseId: string;
  topic: MapTopicDetail;
  /** Whether the KC panel shows its other stats. */
  details?: boolean;
  topics: MapTopic[];
  map: KnowledgeMapView;
  /** Each KC's level and when it comes back, as the page says it. */
  levels?: Record<string, string>;
}) {
  const parent = topics.find(({ id }) => id === topic.parentId);
  const children = topics.filter(({ parentId }) => parentId === topic.id);
  const ownKcs = topic.kcs.length > 0;
  const index = topics.findIndex(({ id }) => id === topic.id);
  const previous = topics[index - 1];
  const next = topics[index + 1];
  const holder = (kcId: string) =>
    topics.find(({ kcs }) => kcs.some(({ id }) => id === kcId));

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col gap-6 px-4 pt-8 pb-4 sm:px-6">
      <PageHeader
        title={topic.name}
        description={
          topic.centralQuestion ?? (parent && `Part of ${parent.name}`)
        }
      />
      <div className="flex max-w-3xl flex-col gap-4 text-sm">
        {children.length > 0 && (
          <Section title="Topics inside">
            <ul className="list-disc pl-5">
              {children.map((child) => (
                <li key={child.id}>
                  <Link
                    href={topicPath(courseId, child.id)}
                    className="underline underline-offset-2"
                  >
                    {child.name}
                  </Link>
                </li>
              ))}
            </ul>
          </Section>
        )}
        {topic.anchors.length > 0 && (
          <Section title="Builds on">
            <ul className="list-disc pl-5">
              {topic.anchors.map((anchor) => {
                const held = holder(anchor.id);
                return (
                  <li key={anchor.id}>
                    {held ? (
                      <Link
                        href={topicPath(courseId, held.id)}
                        className="underline underline-offset-2"
                      >
                        {anchor.name}
                      </Link>
                    ) : (
                      anchor.name
                    )}
                  </li>
                );
              })}
            </ul>
          </Section>
        )}
        {ownKcs && (
          <Section title="What you'll learn">
            <ol className="list-decimal pl-5">
              {topic.kcs.map((kc) => (
                <li key={kc.id}>
                  {kc.name}
                  {levels[kc.id] && (
                    <span className="text-muted-foreground">
                      {" "}
                      · {levels[kc.id]}
                    </span>
                  )}
                </li>
              ))}
            </ol>
          </Section>
        )}
        {topic.readingSections.length > 0 && (
          <Section title="Read">
            <ul className="list-disc pl-5">
              {topic.readingSections.map((section) => (
                <li key={section.href}>
                  <Link
                    href={section.href}
                    className="underline underline-offset-2"
                  >
                    {section.label}
                  </Link>
                </li>
              ))}
            </ul>
          </Section>
        )}
      </div>

      <nav
        aria-label="Topics in order"
        className="flex flex-wrap justify-between gap-3 text-sm"
      >
        {previous ? (
          <Link
            href={topicPath(courseId, previous.id)}
            className="inline-flex items-center gap-1 underline underline-offset-2"
          >
            <ArrowLeftIcon className="size-4" />
            Previous: {previous.name}
          </Link>
        ) : (
          <span />
        )}
        {next && (
          <Link
            href={topicPath(courseId, next.id)}
            className="inline-flex items-center gap-1 underline underline-offset-2"
          >
            Next: {next.name}
            <ArrowRightIcon className="size-4" />
          </Link>
        )}
      </nav>

      {ownKcs && (
        <div className="flex h-[36rem] flex-col">
          <KnowledgeMap
            map={restrictMapToTopic(map, topic)}
            details={details}
            levels={levels}
          />
        </div>
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-1">
      <h2 className="font-medium">{title}</h2>
      {children}
    </section>
  );
}

import Link from "next/link";
import { Covered } from "@/components/covered";
import { Markdown } from "@/components/markdown";
import { PageFrame } from "@/components/page-frame";
import { Badge } from "@/components/ui/badge";
import { UncoverSwitch } from "@/components/uncover-switch";
import { BackLink } from "@/features/developer/components/back-link";
import { PageLink } from "@/features/developer/components/page-link";
import { title } from "@/features/developer/domain/event-text";
import type { RunTopics } from "@/features/developer/types";
import { runPath, topicStoryPath } from "@/lib/developer-paths";
import { counted } from "@/lib/run-story";
import { cn } from "@/lib/utils";

type Material = RunTopics["materials"][number];
type Line = Material["entries"][number];

/** A task or solution is covered with its title and topics, as in a call. */
const isOpen = ({ kind }: Line["entry"]) =>
  kind === "lecture" || kind === "information";

const COLUMNS =
  "grid min-w-0 gap-x-4 gap-y-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,20rem)]";

/** Each Material page by page, with the topic the app made of each section. */
export function TopicsView({
  topics: { runId, courseName, topics, materials },
}: {
  topics: RunTopics;
}) {
  const withoutSection = topics.filter(({ sections }) => sections.length === 0);
  return (
    <PageFrame
      variant="wide"
      eyebrow={<BackLink href={runPath(runId)} label="Preparation" />}
      title={`Topics of ${courseName ?? "a deleted course"}`}
      description={`${counted(topics.length, "topic")} from ${counted(materials.length, "material")}. Compare the order and the split of each material with the topics on the right.`}
      actions={<UncoverSwitch />}
    >
      <p className="text-sm text-muted-foreground">
        A row is a section or a task, as the first step listed it. A line
        between rows means that the topic changes. Yellow rows are information,
        such as an agenda or a learning goal: no later step gets them. Open a
        page to see the slide, or a topic to see where it came from.
      </p>
      {materials.map((material) => (
        <MaterialTopics key={material.id} runId={runId} material={material} />
      ))}
      {withoutSection.length > 0 && (
        <section
          aria-label="Topics without a section"
          className="flex flex-col gap-2 text-sm"
        >
          <h2 className="font-medium">Topics without a section</h2>
          <p className="text-muted-foreground">
            Made from tasks alone, mostly because their lecture isn&apos;t
            uploaded yet.
          </p>
          <ul className="flex flex-col gap-1">
            {withoutSection.map((topic) => (
              <li key={topic.id}>
                <TopicLink runId={runId} topic={topic} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </PageFrame>
  );
}

function MaterialTopics({
  runId,
  material,
}: {
  runId: string;
  material: Material;
}) {
  const { name, entries, topics } = material;
  const key = (line: Line | undefined) =>
    line?.topics.map(({ id }) => id).join(" ");
  return (
    <details className="min-w-0 rounded-xl border bg-card">
      <summary className="cursor-pointer px-4 py-3 text-sm">
        <span className="font-medium">{name}</span>{" "}
        <span className="text-muted-foreground">
          {counted(entries.length, "section or task", "sections and tasks")},{" "}
          {counted(topics.length, "topic")}
        </span>
      </summary>
      <ol aria-label={name} className="border-t text-sm">
        {entries.map((line, index) => {
          const { entry } = line;
          const isCovered = !isOpen(entry);
          const before = entries[index - 1];
          const isNew =
            !before ||
            isCovered ||
            !isOpen(before.entry) ||
            key(line) !== key(before);
          const row = (
            <>
              <Entry entry={entry} />
              <span>
                {isNew &&
                  line.topics.map((topic) => (
                    <TopicLink key={topic.id} runId={runId} topic={topic} />
                  ))}
                {line.topics.length === 0 && (
                  <span className="text-muted-foreground">
                    {entry.kind === "information"
                      ? "not used for the topics"
                      : "no topic"}
                  </span>
                )}
              </span>
            </>
          );
          return (
            <li
              key={entry.id}
              className={cn(
                "grid gap-x-4 gap-y-1 px-4 py-1.5 sm:grid-cols-[4.5rem_minmax(0,1fr)]",
                isNew && index > 0 && "border-t",
                entry.kind === "information" && "bg-amber-500/10",
              )}
            >
              <span>
                <PageLink
                  materialId={material.materialId}
                  name={name}
                  from={entry.pageFrom}
                  to={entry.pageTo}
                />
              </span>
              {isCovered ? (
                <Covered what={`${title(entry.kind)} ${entry.id}`}>
                  <div className={COLUMNS}>{row}</div>
                </Covered>
              ) : (
                <div className={COLUMNS}>{row}</div>
              )}
            </li>
          );
        })}
      </ol>
    </details>
  );
}

function Entry({ entry }: { entry: Line["entry"] }) {
  const about = (
    <Markdown className="min-w-0 text-muted-foreground">
      {[entry.about, ...entry.parts.map((part) => `- ${part.asks}`)].join("\n")}
    </Markdown>
  );
  return (
    <details open={entry.kind === "information"} className="min-w-0">
      <summary className="cursor-pointer break-words">
        <span className="font-mono text-xs text-muted-foreground">
          {entry.id}
        </span>{" "}
        {entry.title}{" "}
        {entry.kind !== "lecture" && (
          <Badge variant="secondary">{title(entry.kind)}</Badge>
        )}
      </summary>
      <div className="py-1 pl-4">{about}</div>
    </details>
  );
}

function TopicLink({
  runId,
  topic: { id, title: name },
}: {
  runId: string;
  topic: { id: string; title: string };
}) {
  return (
    <Link
      href={topicStoryPath(runId, id)}
      className="block break-words underline-offset-4 hover:underline"
    >
      <span className="font-mono text-xs text-muted-foreground">{id}</span>{" "}
      <span className="font-medium">{name}</span>
    </Link>
  );
}

import Link from "next/link";
import { Covered } from "@/components/covered";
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
type Row = Material["parts"][number]["rows"][number];

/** Each Material part by part, with the topic that every passage is in. */
export function TopicsView({
  topics: { runId, courseName, map, materials },
}: {
  topics: RunTopics;
}) {
  return (
    <PageFrame
      variant="wide"
      eyebrow={<BackLink href={runPath(runId)} label="Preparation" />}
      title={`Topics of ${courseName ?? "a deleted course"}`}
      description={`${counted(map.topics.length, "topic")} from ${counted(materials.length, "material")}. Compare the order and the split of each material with the topics on the right.`}
      actions={<UncoverSwitch />}
    >
      <p className="text-sm text-muted-foreground">
        A row is a run of passages that went to the same place, with the
        headings in it. Yellow rows are in no topic, with the reason. Open a
        page to see the slide, or a topic to see all its passages and questions.
      </p>
      {map.announced.length > 0 && (
        <p className="text-sm text-muted-foreground">
          Announced, but not uploaded:{" "}
          {map.announced.map((each) => each.title).join(" · ")}
        </p>
      )}
      {materials.map((material) => (
        <MaterialParts key={material.id} runId={runId} material={material} />
      ))}
    </PageFrame>
  );
}

function MaterialParts({
  runId,
  material: { name, materialId, parts },
}: {
  runId: string;
  material: Material;
}) {
  const topics = new Set(
    parts.flatMap(({ rows }) =>
      rows.flatMap((row) => (row.kind === "topic" ? row.topic.id : [])),
    ),
  );
  return (
    <details className="min-w-0 rounded-xl border bg-card">
      <summary className="cursor-pointer px-4 py-3 text-sm">
        <span className="font-medium">{name}</span>{" "}
        <span className="text-muted-foreground">
          {counted(parts.length, "part")}, {counted(topics.size, "topic")}
        </span>
      </summary>
      {parts.map(({ part, rows }) => (
        <section
          key={part.id}
          aria-label={part.title}
          className="border-t text-sm"
        >
          <h2 className="flex flex-wrap items-center gap-2 px-4 pt-3 pb-1.5 font-medium">
            <span className="font-mono text-xs text-muted-foreground">
              {part.id}
            </span>
            <span className="min-w-0 break-words">{part.title}</span>
            <Badge variant="secondary">{title(part.kind)}</Badge>
          </h2>
          <ol className="divide-y">
            {rows.map((row, index) => (
              <li
                key={index}
                className={cn(
                  "grid gap-x-4 gap-y-1 px-4 py-1.5 sm:grid-cols-[4.5rem_minmax(0,1fr)_minmax(0,20rem)]",
                  row.kind === "aside" && "bg-amber-500/10",
                )}
              >
                <span>
                  <PageLink
                    materialId={materialId}
                    name={name}
                    from={row.place.pageFrom}
                    to={row.place.pageTo}
                  />
                </span>
                <RowText row={row} runId={runId} isTaught={teaches(part)} />
              </li>
            ))}
          </ol>
        </section>
      ))}
    </details>
  );
}

const teaches = ({ kind }: { kind: string }) =>
  kind === "teaching" || kind === "other";

/**
 * What stands there and where it went. A question stays covered, and so do
 * the headings of an exam, which can say what it asks.
 */
function RowText({
  row,
  runId,
  isTaught,
}: {
  row: Row;
  runId: string;
  isTaught: boolean;
}) {
  if (row.kind === "question") {
    const { label, asks, points } = row.question;
    return (
      <div className="min-w-0 sm:col-span-2">
        <Covered what="Question">
          <p className="break-words">
            <span className="font-medium">{label}</span>: {asks}
            {points !== null && ` (${counted(points, "point")})`}
          </p>
          {row.topic ? (
            <TopicLink runId={runId} topic={row.topic} />
          ) : (
            <span className="text-muted-foreground">
              {row.announced ? `no material yet: ${row.announced}` : "no topic"}
            </span>
          )}
        </Covered>
      </div>
    );
  }
  if (row.kind === "solution") {
    return (
      <span className="min-w-0 text-muted-foreground sm:col-span-2">
        Solution of {counted(row.of.length, "question")}
      </span>
    );
  }
  const headings = new Set(
    row.passages.flatMap(({ heading }) => heading ?? []),
  );
  return (
    <>
      <span className="min-w-0 break-words text-muted-foreground">
        {isTaught && ([...headings].join(" · ") || "without a heading")}
      </span>
      {row.kind === "topic" ? (
        <TopicLink runId={runId} topic={row.topic} />
      ) : (
        <span className="text-muted-foreground">{row.why}</span>
      )}
    </>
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

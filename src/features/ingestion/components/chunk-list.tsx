import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";
import { Covered } from "@/components/covered";
import { Markdown } from "@/components/markdown";
import { PageFrame } from "@/components/page-frame";
import { UncoverSwitch } from "@/components/uncover-switch";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  OPEN_LABELS,
  type ChunkLabel,
  type ChunkView,
  type MaterialChunks,
} from "@/features/ingestion/types";

const LABEL_NAMES: Record<ChunkLabel, string> = {
  content: "Content",
  exercise: "Exercise",
  solution: "Solution",
  admin: "Admin",
};

function pageRange({ pageFrom, pageTo }: ChunkView): string {
  return pageFrom === pageTo
    ? `Page ${pageFrom}`
    : `Pages ${pageFrom}–${pageTo}`;
}

type ChunkListProps = {
  material: MaterialChunks;
  backHref: string;
};

/**
 * A parsed Material's chunks, read-only, in reading order: each with its
 * label, pages and markdown rendered like the AI's answers (math with KaTeX,
 * Mermaid as a code block). Exercises and solutions are covered.
 */
export function ChunkList({ material, backHref }: ChunkListProps) {
  return (
    <PageFrame
      eyebrow={
        <Button variant="ghost" size="sm" className="-ml-2.5 w-fit" asChild>
          <Link href={backHref}>
            <ArrowLeftIcon data-icon="inline-start" />
            Materials
          </Link>
        </Button>
      }
      title={material.name}
      actions={<UncoverSwitch />}
    >
      {material.chunks.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {material.parseStatus === "parsed"
            ? "Parsing found no content in this material."
            : "This material has not been parsed yet."}
        </p>
      ) : (
        <ol aria-label="Chunks" className="flex flex-col gap-4">
          {material.chunks.map((chunk) => (
            <li key={chunk.id}>
              <ChunkCard chunk={chunk} />
            </li>
          ))}
        </ol>
      )}
    </PageFrame>
  );
}

function ChunkCard({ chunk }: { chunk: ChunkView }) {
  // The chunk's own headings, scaled to the card.
  const text = (
    <Markdown className="min-w-0 [&_h1]:text-xl [&_h2]:text-lg [&_h3]:text-base">
      {chunk.markdown}
    </Markdown>
  );
  return (
    <article
      aria-label={`${LABEL_NAMES[chunk.label]}, ${pageRange(chunk)}`}
      className="flex scroll-mt-4 flex-col gap-3 rounded-xl border bg-card px-5 py-4 text-sm target:ring-2 target:ring-ring"
    >
      <header className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <Badge variant="secondary">{LABEL_NAMES[chunk.label]}</Badge>
        <span>{pageRange(chunk)}</span>
      </header>
      {OPEN_LABELS.has(chunk.label) ? (
        text
      ) : (
        <Covered what={LABEL_NAMES[chunk.label]}>{text}</Covered>
      )}
    </article>
  );
}

import { BookOpenIcon } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { PageFrame } from "@/components/page-frame";
import { Button } from "@/components/ui/button";
import { ChapterText } from "@/features/chapters/components/chapter-text";
import { MissingChapters } from "@/features/chapters/components/missing-chapters";
import type { SummaryView } from "@/features/chapters/server/queries";

/**
 * All of a Course's chapters as one text, in the order of the Topics, with a
 * table of contents, and at the top what has no chapter yet.
 */
export function SummaryPage({
  summary,
  planHref,
}: {
  summary: SummaryView;
  planHref: string;
}) {
  const { chapters, missing } = summary;
  if (chapters.length === 0) {
    return (
      <PageFrame title="Summary">
        <EmptyState
          icon={<BookOpenIcon className="size-6" />}
          title="No chapter yet"
          description="The Summary collects every chapter once you have read one."
          action={
            <Button asChild>
              <Link href={planHref}>Open the plan</Link>
            </Button>
          }
        />
      </PageFrame>
    );
  }
  return (
    <PageFrame title="Summary">
      {missing.length > 0 && <MissingChapters missing={missing} />}
      <nav aria-label="Table of contents">
        <ol className="flex list-decimal flex-col gap-1 pl-5 text-sm">
          {chapters.map((chapter) => (
            <li key={chapter.id}>
              <a href={`#chapter-${chapter.id}`} className="underline">
                {chapter.title}
              </a>
            </li>
          ))}
        </ol>
      </nav>
      {chapters.map((chapter) => (
        <article
          key={chapter.id}
          id={`chapter-${chapter.id}`}
          className="border-t pt-6"
        >
          <ChapterText
            text={chapter.text}
            materials={summary.materials}
            pictures={summary.pictures}
          />
        </article>
      ))}
    </PageFrame>
  );
}

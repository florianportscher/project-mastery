import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { GraphEditor } from "@/features/chapters/components/graph-editor";
import type { GraphPage as Graph } from "@/features/chapters/server/graph";

/** The Course's graph: a header and the editor. */
export function GraphScreen({
  courseId,
  graph,
  backHref,
}: {
  courseId: string;
  graph: Graph;
  /** Where a Student who came from a session goes back to. */
  backHref: string | null;
}) {
  const empty = graph.boxes.length === 0 && graph.loose.length === 0;
  return (
    <div className="flex flex-col gap-4 px-4 py-6">
      <PageHeader title="Graph" />
      {backHref && (
        <Link href={backHref} className="self-start underline">
          Back to the session
        </Link>
      )}
      <p className="text-sm text-muted-foreground">
        Connect the ideas of your chapters: drag them in, group them and draw
        arrows that say what they mean. It is yours, and you can skip it.
      </p>
      {empty && (
        <p className="text-sm text-muted-foreground">
          The ideas of a chapter lie here once you have read one.
        </p>
      )}
      <GraphEditor courseId={courseId} page={graph} />
    </div>
  );
}

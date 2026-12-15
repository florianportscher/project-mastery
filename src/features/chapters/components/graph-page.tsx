import { WaypointsIcon } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { PageFrame } from "@/components/page-frame";
import { GraphEditor } from "@/features/chapters/components/graph-editor";
import type { GraphPage as Graph } from "@/features/chapters/server/graph";

/** The Course's graph: the page frame at full width and the editor. */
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
    <PageFrame
      variant="canvas"
      title="Graph"
      description={
        empty
          ? undefined
          : "Connect the ideas of your chapters: drag them in, group them and draw arrows that say what they mean. It is yours, and you can skip it."
      }
      eyebrow={
        backHref && (
          <Link href={backHref} className="self-start underline">
            Back to the session
          </Link>
        )
      }
    >
      {empty ? (
        <EmptyState
          icon={<WaypointsIcon />}
          title="No ideas yet"
          description="The ideas of a chapter lie here once you have read one."
        />
      ) : (
        <GraphEditor courseId={courseId} page={graph} />
      )}
    </PageFrame>
  );
}

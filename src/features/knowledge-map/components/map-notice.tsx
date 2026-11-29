import type { MapBuild } from "@/features/knowledge-map/types";
import { UpdateLine } from "./build-panel";
import { BuildButton } from "./map-build-controls";

/**
 * The one notice under the Course home's status line, only when the map
 * needs the Student: an update running, a failed update or Materials that
 * changed since the build, in that priority. Nothing otherwise, and nothing
 * for a first build, whose panel tells its own state.
 */
export function MapNotice({
  courseId,
  build,
  needsUpdate,
  canBuild,
}: {
  courseId: string;
  build: MapBuild;
  needsUpdate: boolean;
  canBuild: boolean;
}) {
  // Without a finished build there is no map to update: the panel or the
  // empty state speaks.
  if (!build?.finishedAt) return null;
  const button = (label?: string) => (
    <BuildButton
      courseId={courseId}
      hasMap
      disabled={!canBuild}
      size="sm"
      variant="outline"
      label={label}
    />
  );
  if (build.status === "building") {
    return (
      <div
        role="status"
        aria-label="Map notice"
        className="flex flex-col gap-1.5 text-sm text-muted-foreground"
      >
        <p>Updating your map…</p>
        <UpdateLine progress={build.progress} />
      </div>
    );
  }
  if (build.status === "failed") {
    return (
      <div
        role="status"
        aria-label="Map notice"
        className="flex flex-wrap items-center gap-3 text-sm"
      >
        <p className="text-destructive">The map update failed.</p>
        {button("Try again")}
      </div>
    );
  }
  if (!needsUpdate) return null;
  return (
    <div
      role="status"
      aria-label="Map notice"
      className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground"
    >
      <p>Your materials changed.</p>
      {button()}
    </div>
  );
}

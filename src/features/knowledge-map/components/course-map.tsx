"use client";

import { WaypointsIcon } from "lucide-react";
import type { ReactNode } from "react";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import type {
  KnowledgeMapView,
  MapBuild,
  MapTopic,
  MapTopicBadges,
  MapTopicStudies,
} from "@/features/knowledge-map/types";
import { BuildPanel, UpdateLine } from "./build-panel";
import { CourseMapGraph } from "./course-map-graph";
import { BuildButton, useBuildPolling } from "./map-build-controls";

/**
 * A Course's home, the Course map: the build's state while it runs or
 * failed, the Progress and Readiness lines (`progressLine` and
 * `readinessLine`, slots, since the study feature that owns them depends
 * on this one), the Today card (`today`, a slot too), then its Topic tree
 * as a graph of nested boxes filling the rest of the page, each with how
 * many of its KCs are learned and its Readiness from `topicStudies` and its
 * plan badges from `topicBadges`, which the page passes in since the study
 * feature computes them. The page refreshes itself while a build runs. The
 * Update map button and the check report live on the Materials tab.
 */
export function CourseMap({
  map,
  topics,
  topicStudies,
  topicBadges,
  progressLine,
  readinessLine,
  today,
}: {
  map: KnowledgeMapView;
  /** The Topic tree in tree order; empty before a build stored Topics. */
  topics: MapTopic[];
  topicStudies: MapTopicStudies;
  topicBadges: MapTopicBadges;
  /** The study feature's Progress line, shown in the header. */
  progressLine: ReactNode;
  /** The study feature's Readiness line, shown in the header. */
  readinessLine?: ReactNode;
  /** The study feature's Today card, shown above the graph. */
  today?: ReactNode;
}) {
  const { kcs } = map;
  const building = map.build?.status === "building";
  const failed = map.build?.status === "failed";
  const showsBuildPanel =
    (building && (kcs.length === 0 || topics.length === 0)) ||
    (failed && map.build?.finishedAt == null);
  useBuildPolling(building);
  const tryAgain = (
    <BuildButton
      courseId={map.courseId}
      hasMap={map.build?.finishedAt != null}
      disabled={!map.canBuild}
      label="Try again"
    />
  );
  const buildButton = (
    <BuildButton
      courseId={map.courseId}
      hasMap={map.build?.finishedAt != null}
      disabled={!map.canBuild}
    />
  );
  const updateButton = (
    <BuildButton
      courseId={map.courseId}
      hasMap
      disabled={!map.canBuild}
      size="sm"
      variant="outline"
    />
  );

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col gap-6 px-4 pt-8 pb-4 sm:px-6">
      <div className="flex flex-col gap-3">
        <PageHeader
          title="Course map"
          description="What your materials teach, and where you stand on each part."
        />
        <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1 text-sm text-muted-foreground">
          <BuildStatus
            build={map.build}
            panel={showsBuildPanel}
            tryAgain={tryAgain}
          />
          {kcs.length > 0 && (
            <>
              {progressLine}
              {readinessLine}
            </>
          )}
        </div>
        {!building && map.needsUpdate && map.build?.finishedAt && (
          <div
            role="note"
            aria-label="Map update"
            className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground"
          >
            <p>Your Materials changed since the map was last built.</p>
            {updateButton}
          </div>
        )}
      </div>

      {showsBuildPanel && map.build ? (
        <div className="flex min-h-0 flex-1">
          <BuildPanel
            startedAt={map.build.startedAt}
            progress={map.build.progress}
            found={kcs.length}
            failure={
              failed
                ? {
                    reason: map.build.failureReason ?? "The build stopped.",
                    action: tryAgain,
                  }
                : undefined
            }
          />
        </div>
      ) : kcs.length === 0 ? (
        <div className="max-w-3xl">
          <EmptyState
            icon={<WaypointsIcon />}
            title="No map yet"
            description="Parse your materials, then build the map of what they teach."
            action={buildButton}
          />
        </div>
      ) : topics.length === 0 ? (
        <div className="max-w-3xl">
          <EmptyState
            icon={<WaypointsIcon />}
            title="Update map to finish your Topics"
            description="The last update stopped before it grouped your KCs into Topics."
            action={buildButton}
          />
        </div>
      ) : (
        <>
          <div className="flex shrink-0 flex-col gap-6">{today}</div>
          <div className="min-h-96 flex-1">
            <CourseMapGraph
              map={map}
              topics={topics}
              topicStudies={topicStudies}
              topicBadges={topicBadges}
            />
          </div>
        </>
      )}
    </div>
  );
}

/** The running or failed build under the title; with `panel`, it shows it. */
function BuildStatus({
  build,
  panel,
  tryAgain,
}: {
  build: MapBuild;
  panel: boolean;
  tryAgain: ReactNode;
}) {
  if (panel || !build) return null;
  return (
    <div
      role="status"
      aria-label="Build status"
      className="flex flex-col gap-1 text-sm text-muted-foreground"
    >
      {build.status === "building" && <UpdateLine progress={build.progress} />}
      {build.status === "failed" && (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-destructive">
            Build failed: {build.failureReason}
          </p>
          {tryAgain}
        </div>
      )}
    </div>
  );
}

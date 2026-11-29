"use client";

import { WaypointsIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import type {
  KnowledgeMapView,
  MapTopic,
  MapTopicBadges,
  MapTopicStudies,
} from "@/features/knowledge-map/types";
import { BuildPanel } from "./build-panel";
import { CourseMapGraph } from "./course-map-graph";
import { BuildButton, useBuildPolling } from "./map-build-controls";
import { MapNotice } from "./map-notice";

/**
 * A Course's home, the Course map: the Course name over one status line
 * (`statusLine`, a slot, since the study feature that owns it depends on
 * this one) and at most one `MapNotice`, the Today card (`today`, a slot
 * too), then its Topic tree as a graph of nested boxes filling the rest of
 * the page, each with how many of its KCs are learned and its Readiness
 * from `topicStudies` and its plan badges from `topicBadges`, which the
 * page passes in since the study feature computes them. The first build's
 * panel replaces the graph while it runs. The page refreshes itself while a
 * build runs. The Update map controls and the check report live on the
 * Materials tab.
 */
export function CourseMap({
  courseName,
  materialsHref,
  map,
  topics,
  topicStudies,
  topicBadges,
  statusLine,
  today,
}: {
  courseName: string;
  /** The Materials tab, linked to when nothing is parsed to build from. */
  materialsHref: string;
  map: KnowledgeMapView;
  /** The Topic tree in tree order; empty before a build stored Topics. */
  topics: MapTopic[];
  topicStudies: MapTopicStudies;
  topicBadges: MapTopicBadges;
  /** The study feature's status line, shown under the title. */
  statusLine: ReactNode;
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
  const hasMap = map.build?.finishedAt != null;
  const buildButton = (
    <BuildButton
      courseId={map.courseId}
      hasMap={hasMap}
      disabled={!map.canBuild}
      label={hasMap ? undefined : "Build map"}
    />
  );

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col gap-6 px-4 pt-8 pb-4 sm:px-6">
      <div className="flex flex-col gap-3">
        <PageHeader title={courseName} />
        {kcs.length > 0 && (
          <div className="text-sm text-muted-foreground">{statusLine}</div>
        )}
        {!showsBuildPanel && (
          <MapNotice
            courseId={map.courseId}
            build={map.build}
            needsUpdate={map.needsUpdate}
            canBuild={map.canBuild}
          />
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
            description="Build the map of what your materials teach."
            action={
              map.canBuild ? (
                buildButton
              ) : (
                <Button asChild size="sm">
                  <Link href={materialsHref}>Upload materials</Link>
                </Button>
              )
            }
          />
        </div>
      ) : topics.length === 0 ? (
        <div className="max-w-3xl">
          <EmptyState
            icon={<WaypointsIcon />}
            title="Update map to finish your Topics"
            description="The last update stopped before it grouped what you'll learn into Topics."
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

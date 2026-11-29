"use client";

import { RotateCwIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  type ComponentProps,
  type ReactNode,
  useEffect,
  useState,
  useTransition,
} from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import {
  checkReportLine,
  pagesText,
} from "@/features/knowledge-map/domain/check-report";
import { startKnowledgeMapBuild } from "@/features/knowledge-map/server/actions";
import type { KnowledgeMapView } from "@/features/knowledge-map/types";
import { UpdateLine } from "./build-panel";

const dateFormat = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeStyle: "short",
});

const BUILD_POLL_MS = 2000;

export function FormattedTime({ iso }: { iso: string }) {
  return (
    <time dateTime={iso} suppressHydrationWarning>
      {dateFormat.format(new Date(iso))}
    </time>
  );
}

/**
 * The map's state on the Materials tab: when it was built with Update map,
 * the running update's progress, a failed update's reason with Try again,
 * and what the check report says of a weak map. The page refreshes itself while a build runs.
 */
export function MapBuildState({
  map,
  checkDetails = false,
}: {
  map: KnowledgeMapView;
  /** Whether to show the check report's full lists: outside production. */
  checkDetails?: boolean;
}) {
  const { build } = map;
  const building = build?.status === "building";
  const failed = build?.status === "failed";
  const hasMap = build?.finishedAt != null;
  useBuildPolling(building);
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
    <section
      aria-label="Map"
      className="flex flex-col gap-3 rounded-xl border bg-card px-4 py-3 text-sm"
    >
      <div
        role="status"
        aria-label="Build status"
        className="flex flex-wrap items-center justify-between gap-3"
      >
        <p className="text-muted-foreground">
          {hasMap && build?.finishedAt ? (
            <>
              Map built <FormattedTime iso={build.finishedAt} />
            </>
          ) : building ? (
            "Building your map."
          ) : (
            "No map yet."
          )}
        </p>
        {!building && !failed && (
          <BuildButton
            courseId={map.courseId}
            hasMap={hasMap}
            disabled={!map.canBuild}
            size="sm"
            variant="outline"
            label={hasMap ? undefined : "Build map"}
          />
        )}
      </div>
      {building && build && <UpdateLine progress={build.progress} />}
      {failed && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-destructive">
            The map update failed:{" "}
            {build?.failureReason ?? "The build stopped."}
          </p>
          <BuildButton
            courseId={map.courseId}
            hasMap={hasMap}
            disabled={!map.canBuild}
            size="sm"
            label="Try again"
          />
        </div>
      )}
      {!building && (
        <MapCheck
          report={map.checkReport}
          details={checkDetails}
          updateButton={updateButton}
        />
      )}
    </section>
  );
}

/**
 * What the last build's check report says of a weak map: one line when it
 * left pages unread or parts covered only in part, with Update map, and
 * with `details` (outside production) its full lists.
 */
export function MapCheck({
  report,
  details,
  updateButton,
}: {
  report: KnowledgeMapView["checkReport"];
  details: boolean;
  updateButton: ReactNode;
}) {
  if (!report) return null;
  const line = checkReportLine(report);
  const lists = [
    {
      title: "Pages without KCs",
      items: report.uncitedPages.map(
        (entry) => `${entry.material} ${pagesText(entry.pages)}`,
      ),
    },
    { title: "Exercises without KCs", items: report.exercisesWithoutKcs },
    {
      title: "Units below the coverage bar",
      items: report.unitsBelowCoverage.map(
        (unit) => `${unit.unit}: ${Math.round(unit.coverage * 100)}%`,
      ),
    },
    { title: "Units the AI gave up on", items: report.unitsNotExtracted },
  ].filter((list) => list.items.length > 0);
  if (!line && !(details && lists.length > 0)) return null;
  return (
    <div
      role="note"
      aria-label="Map check"
      className="flex flex-col gap-2 text-sm text-muted-foreground"
    >
      {line && (
        <div className="flex flex-wrap items-center gap-3">
          <p>{line}.</p>
          {updateButton}
        </div>
      )}
      {details && lists.length > 0 && (
        <details>
          <summary className="cursor-pointer">Check report</summary>
          <div className="mt-2 flex flex-col gap-2">
            {lists.map((list) => (
              <div key={list.title}>
                <p className="font-medium text-foreground">{list.title}</p>
                <ul className="list-inside list-disc">
                  {list.items.map((item, index) => (
                    // Two Exercises on one page share a label.
                    <li key={`${index}:${item}`}>{item}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}

/**
 * Starts a build: Build before the first map, Update map after, which maps
 * what Materials added or deleted since. Disabled while one runs or before a
 * Material is parsed.
 */
export function BuildButton({
  courseId,
  hasMap,
  disabled,
  size,
  variant,
  label,
}: {
  label?: string;
  courseId: string;
  hasMap: boolean;
  disabled: boolean;
  size?: ComponentProps<typeof Button>["size"];
  variant?: ComponentProps<typeof Button>["variant"];
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        size={size}
        variant={variant}
        disabled={disabled || isPending}
        onClick={() =>
          startTransition(async () => {
            setError(null);
            const result = await startKnowledgeMapBuild({ courseId });
            if (!result.ok) setError(result.message);
            router.refresh();
          })
        }
      >
        {isPending ? (
          <Spinner data-icon="inline-start" />
        ) : (
          <RotateCwIcon data-icon="inline-start" />
        )}
        {label ?? (hasMap ? "Update map" : "Build knowledge map")}
      </Button>
      {error && (
        <span role="alert" className="text-sm text-destructive">
          {error}
        </span>
      )}
    </div>
  );
}

export function useBuildPolling(building: boolean) {
  const router = useRouter();
  useEffect(() => {
    if (!building) return;
    const timer = setInterval(() => router.refresh(), BUILD_POLL_MS);
    return () => clearInterval(timer);
  }, [building, router]);
}

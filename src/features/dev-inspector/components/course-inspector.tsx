import { SendToDeveloper } from "@/features/dev-inspector/components/send-to-developer";
import {
  BuildSection,
  ExercisesSection,
  TopicsSection,
} from "@/features/dev-inspector/components/exercises-topics-build";
import {
  ChunksSection,
  MaterialsSection,
} from "@/features/dev-inspector/components/materials-outline";
import {
  KcsSection,
  UnitsSection,
} from "@/features/dev-inspector/components/units-kcs";
import { callFlags, callsByUnit } from "@/features/dev-inspector/domain/calls";
import { buildLookup } from "@/features/dev-inspector/domain/lookup";
import type {
  DevCalls,
  DevUnit,
  Flags,
  Snapshot,
} from "@/features/dev-inspector/types";

const SECTIONS = [
  ["materials", "Materials"],
  ["chunks", "Chunks"],
  ["units", "Units"],
  ["kcs", "KCs"],
  ["exercises", "Exercises"],
  ["topics", "Topics"],
  ["build", "Build"],
] as const;

/**
 * The developer view of a Course's map build: what the parse and build
 * stored, every part linked to the others, suspect spots flagged.
 */
export function CourseInspector({
  snapshot,
  units,
  flags,
  calls,
  buildSent,
}: {
  snapshot: Snapshot;
  units: DevUnit[];
  flags: Flags;
  calls: DevCalls;
  /** Whether this build was sent to the developer; null without a build. */
  buildSent: boolean | null;
}) {
  const lookup = buildLookup(snapshot, units);
  const traced = calls.status === "ok" ? calls.calls : [];
  const marks = callFlags(traced, snapshot.build?.startedAt ?? null);
  const counts = [
    [flags.chunksWithoutKcs.size, "content chunks without KCs", "chunks"],
    [flags.kcsWithoutSources.size, "KCs without sources", "kcs"],
    [flags.nearDuplicates.size, "near-duplicate KCs", "kcs"],
    [flags.unitsBelowCoverage.size, "units below coverage", "units"],
    [flags.unreadPages.size, "unread pages", "materials"],
    [marks.failed.size, "failed calls", "build"],
    [marks.retried.size, "retried calls", "build"],
  ] as const;
  return (
    <div className="mx-auto max-w-5xl space-y-8 p-4">
      <div className="sticky top-0 z-10 -mx-4 space-y-2 border-b bg-background px-4 py-2">
        <div className="flex items-center justify-between gap-3">
          <nav className="flex flex-wrap gap-3 text-sm">
            {SECTIONS.map(([id, label]) => (
              <a
                key={id}
                href={`#${id}`}
                className="text-blue-700 hover:underline dark:text-blue-300"
              >
                {label}
              </a>
            ))}
          </nav>
          {buildSent !== null && (
            <SendToDeveloper
              // A new build is a new flag target.
              key={`${snapshot.build?.appCommit}-${snapshot.build?.startedAt}`}
              buildStartedAt={snapshot.build?.startedAt}
              courseId={snapshot.course.id}
              sent={buildSent}
            />
          )}
        </div>
        <p className="flex flex-wrap gap-x-2 text-xs text-red-800 dark:text-red-200">
          <span>⚑</span>
          {counts.map(([n, label, section], i) => (
            <span key={label}>
              <a href={`#${section}`} className="hover:underline">
                {n} {label}
              </a>
              {i < counts.length - 1 && " ·"}
            </span>
          ))}
        </p>
      </div>
      <MaterialsSection snapshot={snapshot} flags={flags} />
      <ChunksSection snapshot={snapshot} lookup={lookup} flags={flags} />
      <UnitsSection
        snapshot={snapshot}
        units={units}
        lookup={lookup}
        flags={flags}
        unitCalls={calls.status === "ok" ? callsByUnit(traced) : null}
        callFlags={marks}
      />
      <KcsSection snapshot={snapshot} lookup={lookup} flags={flags} />
      <ExercisesSection snapshot={snapshot} lookup={lookup} />
      <TopicsSection snapshot={snapshot} lookup={lookup} />
      <BuildSection
        snapshot={snapshot}
        calls={calls}
        callFlags={marks}
        lookup={lookup}
      />
    </div>
  );
}

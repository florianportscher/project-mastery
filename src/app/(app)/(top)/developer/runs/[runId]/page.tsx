import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireDeveloper } from "@/features/auth/server";
import { materialChunksPath } from "@/features/courses";
import { RunView } from "@/features/developer";
import { getRun } from "@/features/developer/server";
import { runPath } from "@/lib/developer-paths";

export const metadata: Metadata = {
  title: "Run",
};

export default async function RunPage({
  params,
  searchParams,
}: PageProps<"/developer/runs/[runId]">) {
  const { runId } = await params;
  await requireDeveloper(runPath(runId));
  const { preparation } = await searchParams;
  const run = await getRun(runId, Number(preparation) || undefined);
  if (!run) notFound();

  const { courseId, materialId } = run;
  return (
    <RunView
      run={run}
      resultHref={
        courseId && materialId
          ? materialChunksPath(courseId, materialId)
          : undefined
      }
    />
  );
}

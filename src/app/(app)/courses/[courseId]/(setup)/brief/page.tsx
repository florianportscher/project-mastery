import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Brief, BriefLayout, BriefPanel, briefPath } from "@/features/brief";
import { getBrief } from "@/features/brief/server";
import { getDailyLimitStatus } from "@/features/usage/server";
import { requireUser } from "@/lib/auth/user";

export const metadata: Metadata = {
  title: "Brief",
};

export default async function BriefPage({
  params,
}: PageProps<"/courses/[courseId]/brief">) {
  const { courseId } = await params;
  await requireUser(briefPath(courseId));
  const [brief, dailyLimit] = await Promise.all([
    getBrief(courseId),
    getDailyLimitStatus(),
  ]);
  if (!brief) notFound();

  return (
    <BriefLayout
      conversation={<Brief brief={brief} dailyLimit={dailyLimit} />}
      panel={<BriefPanel brief={brief} />}
    />
  );
}

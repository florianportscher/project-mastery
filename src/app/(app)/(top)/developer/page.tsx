import type { Metadata } from "next";
import { requireDeveloper } from "@/features/auth/server";
import { COURSE_LIST_PATH } from "@/features/courses";
import { OverviewView } from "@/features/developer";
import { getOverview } from "@/features/developer/server";
import { DEVELOPER_PATH } from "@/lib/developer-paths";

export const metadata: Metadata = {
  title: "Developer view",
};

export default async function DeveloperPage() {
  await requireDeveloper(DEVELOPER_PATH);
  return (
    <OverviewView overview={await getOverview()} backHref={COURSE_LIST_PATH} />
  );
}

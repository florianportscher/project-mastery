import type { Metadata } from "next";
import { requireDeveloper } from "@/features/auth/server";
import { ClearView } from "@/features/developer";
import { getStoredData } from "@/features/developer/server";
import { DEVELOPER_CLEAR_PATH } from "@/lib/developer-paths";

export const metadata: Metadata = {
  title: "Clear data",
};

export default async function DeveloperClearPage() {
  await requireDeveloper(DEVELOPER_CLEAR_PATH);
  return <ClearView courses={await getStoredData()} />;
}

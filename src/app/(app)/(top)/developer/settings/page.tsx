import type { Metadata } from "next";
import { requireDeveloper } from "@/features/auth/server";
import { SettingsView } from "@/features/developer";
import { getTaskDefaults } from "@/features/developer/server";
import { getTaskSettings } from "@/features/usage/server";
import { DEVELOPER_SETTINGS_PATH } from "@/lib/developer-paths";

export const metadata: Metadata = {
  title: "Models and prompts",
};

export default async function DeveloperSettingsPage() {
  await requireDeveloper(DEVELOPER_SETTINGS_PATH);
  return (
    <SettingsView
      defaults={getTaskDefaults()}
      settings={await getTaskSettings()}
    />
  );
}

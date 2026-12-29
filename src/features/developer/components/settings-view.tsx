import { PageFrame } from "@/components/page-frame";
import { BackLink } from "@/features/developer/components/back-link";
import { TaskSettingsForm } from "@/features/developer/components/task-settings-form";
import type { TaskDefaults } from "@/features/developer/types";
import type { TaskSettings } from "@/features/usage";
import { DEVELOPER_PATH } from "@/lib/developer-paths";

/** Another model, effort or prompt per AI task, for the own account. */
export function SettingsView({
  defaults,
  settings,
}: {
  defaults: TaskDefaults[];
  settings: Record<string, TaskSettings>;
}) {
  return (
    <PageFrame
      variant="wide"
      eyebrow={<BackLink href={DEVELOPER_PATH} label="Developer view" />}
      title="Models and prompts"
      description="Changes count for your account only, from the next AI call on. Every call records the model, effort and prompt it used."
    >
      {defaults.map((task) => (
        <TaskSettingsForm
          key={task.task}
          defaults={task}
          settings={settings[task.task]}
        />
      ))}
    </PageFrame>
  );
}

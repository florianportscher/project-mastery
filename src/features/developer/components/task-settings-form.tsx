"use client";

import { useId, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SpokenTextarea } from "@/features/dictation";
import { title } from "@/features/developer/domain/event-text";
import type { TaskDefaults } from "@/features/developer/types";
import {
  EFFORTS,
  saveTaskSettings,
  type Effort,
  type TaskSettings,
} from "@/features/usage";
import { MODEL_PRICES } from "@/lib/ai/prices";

/** A Select has no empty value, so the app's default needs a name. */
const DEFAULT = "default";

const priceText = (modelId: string) => {
  const price = MODEL_PRICES[modelId];
  return price ? ` · $${price.input} in, $${price.output} out per million` : "";
};

export function TaskSettingsForm({
  defaults,
  settings,
}: {
  defaults: TaskDefaults;
  settings: TaskSettings | undefined;
}) {
  const id = useId();
  const [modelId, setModelId] = useState(settings?.modelId ?? DEFAULT);
  const [effort, setEffort] = useState<Effort | typeof DEFAULT>(
    settings?.effort ?? DEFAULT,
  );
  const [prompt, setPrompt] = useState(
    settings?.instructions ?? defaults.instructions,
  );
  const [enabled, setEnabled] = useState(settings?.enabled ?? null);
  const [status, setStatus] = useState<{ ok: boolean; text: string }>();
  const [pending, startTransition] = useTransition();
  const [isSpeaking, setSpeaking] = useState(false);
  const ownPrompt = prompt !== defaults.instructions;

  function change(update: () => void) {
    setStatus(undefined);
    update();
  }

  function save() {
    startTransition(async () => {
      const result = await saveTaskSettings({
        task: defaults.task,
        modelId: modelId === DEFAULT ? null : modelId,
        effort: effort === DEFAULT ? null : effort,
        instructions: ownPrompt ? prompt : null,
        enabled,
      });
      setStatus(
        result.ok
          ? { ok: true, text: "Saved. The next call uses it." }
          : { ok: false, text: result.message },
      );
    });
  }

  return (
    <section
      aria-label={title(defaults.task)}
      className="flex flex-col gap-4 rounded-xl border bg-card p-4"
    >
      <h2 className="font-medium">{title(defaults.task)}</h2>
      {/* Locked while saving, so "Saved" always means what is shown. */}
      <fieldset disabled={pending} className="flex min-w-0 flex-col gap-4">
        {defaults.enabled !== null && (
          <Field>
            <FieldLabel htmlFor={`${id}-enabled`}>Runs</FieldLabel>
            <Select
              value={enabled === null ? DEFAULT : enabled ? "on" : "off"}
              onValueChange={(value) =>
                change(() =>
                  setEnabled(value === DEFAULT ? null : value === "on"),
                )
              }
            >
              <SelectTrigger id={`${id}-enabled`} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={DEFAULT}>
                  App default: {defaults.enabled ? "on" : "off"}
                </SelectItem>
                <SelectItem value="on">on</SelectItem>
                <SelectItem value="off">off</SelectItem>
              </SelectContent>
            </Select>
            <FieldDescription>
              The app works without this step. Switched on, it costs time and
              money each time.
            </FieldDescription>
          </Field>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor={`${id}-model`}>Model</FieldLabel>
            <Select
              value={modelId}
              onValueChange={(value) => change(() => setModelId(value))}
            >
              <SelectTrigger id={`${id}-model`} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={DEFAULT}>
                  App default: {defaults.modelId}
                </SelectItem>
                {Object.keys(MODEL_PRICES).map((model) => (
                  <SelectItem key={model} value={model}>
                    {model}
                    {priceText(model)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel htmlFor={`${id}-effort`}>Effort</FieldLabel>
            <Select
              value={effort}
              onValueChange={(value) =>
                change(() => setEffort(value as Effort | typeof DEFAULT))
              }
            >
              <SelectTrigger id={`${id}-effort`} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={DEFAULT}>
                  App default: {defaults.effort}
                </SelectItem>
                {EFFORTS.map((value) => (
                  <SelectItem key={value} value={value}>
                    {value}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        </div>
        <Field>
          <FieldLabel htmlFor={`${id}-prompt`}>Prompt</FieldLabel>
          <SpokenTextarea
            id={`${id}-prompt`}
            value={prompt}
            onText={(text) => change(() => setPrompt(text))}
            onBusyChange={setSpeaking}
            className="max-h-[60vh] min-h-64 font-mono text-xs md:text-xs"
          />
          <FieldDescription>
            {ownPrompt
              ? "This is your own prompt. Later changes to the app's prompt don't reach it."
              : "This is the app's prompt."}
          </FieldDescription>
        </Field>
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={save} disabled={isSpeaking}>
            Save
          </Button>
          {ownPrompt && (
            <Button
              variant="outline"
              onClick={() => change(() => setPrompt(defaults.instructions))}
            >
              Put back the app&apos;s prompt
            </Button>
          )}
          {status && (
            <p
              role={status.ok ? "status" : "alert"}
              className={
                status.ok
                  ? "text-sm text-muted-foreground"
                  : "text-sm text-destructive"
              }
            >
              {status.text}
            </p>
          )}
        </div>
      </fieldset>
    </section>
  );
}

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import type { ActionResult } from "@/lib/validation/action";

const saveTaskSettings = vi.fn<(input: unknown) => Promise<ActionResult>>();
vi.mock("@/features/usage", () => ({
  EFFORTS: ["none", "low"],
  saveTaskSettings: (input: unknown) => saveTaskSettings(input),
}));
const { TaskSettingsForm } = await import("./task-settings-form");

const defaults = {
  task: "ingest",
  modelId: "meta/muse-ember-1.1",
  effort: "none",
  instructions: "The app's prompt",
  enabled: null,
};
const prompt = () => screen.getByRole("textbox", { name: "Prompt" });
const save = () => screen.getByRole("button", { name: "Save" });

test("nothing can change while it saves", async () => {
  const saving = Promise.withResolvers<ActionResult>();
  saveTaskSettings.mockReturnValue(saving.promise);
  render(<TaskSettingsForm defaults={defaults} settings={undefined} />);
  fireEvent.change(prompt(), { target: { value: "Mine" } });
  fireEvent.click(save());

  await waitFor(() => expect(prompt()).toBeDisabled());
  expect(save()).toBeDisabled();
  saving.resolve({ ok: true, data: undefined });
  expect(await screen.findByRole("status")).toHaveTextContent("Saved.");
  await waitFor(() => expect(prompt()).toBeEnabled());
  expect(saveTaskSettings).toHaveBeenCalledWith({
    task: "ingest",
    modelId: null,
    effort: null,
    instructions: "Mine",
    enabled: null,
  });
});

test("putting back the app's prompt stores none of one's own", async () => {
  saveTaskSettings.mockResolvedValue({ ok: false, message: "No luck." });
  render(
    <TaskSettingsForm
      defaults={defaults}
      settings={{
        modelId: null,
        effort: "low",
        instructions: "Mine",
        enabled: true,
      }}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: /Put back/ }));
  expect(prompt()).toHaveValue("The app's prompt");
  fireEvent.click(save());

  expect(await screen.findByRole("alert")).toHaveTextContent("No luck.");
  expect(saveTaskSettings).toHaveBeenLastCalledWith(
    expect.objectContaining({
      effort: "low",
      instructions: null,
      enabled: true,
    }),
  );
});

test("only an optional task can be switched off", () => {
  const { rerender } = render(
    <TaskSettingsForm defaults={defaults} settings={undefined} />,
  );
  expect(screen.queryByRole("combobox", { name: "Runs" })).toBeNull();
  rerender(
    <TaskSettingsForm
      defaults={{ ...defaults, enabled: false }}
      settings={undefined}
    />,
  );
  expect(screen.getByRole("combobox", { name: "Runs" })).toHaveTextContent(
    "App default: off",
  );
});

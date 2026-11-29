import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { TopicChoiceControls } from "./topic-choice-controls";

const setTopicChoice = vi.fn();
vi.mock("@/features/study/server/actions", () => ({
  setTopicChoice: (input: unknown) => setTopicChoice(input),
}));

beforeEach(() => {
  setTopicChoice.mockReset();
  setTopicChoice.mockResolvedValue({ ok: true, data: { reasonKept: true } });
});

const renderControls = (choice: "pinned" | "skipped" | null) =>
  render(<TopicChoiceControls courseId="c1" topicId="t1" choice={choice} />);

async function choose(label: string) {
  fireEvent.keyDown(screen.getByRole("button", { name: "Plan" }), {
    key: "Enter",
  });
  fireEvent.click(await screen.findByRole("menuitemradio", { name: label }));
}

describe("TopicChoiceControls", () => {
  test("the menu shows the current choice", () => {
    renderControls("pinned");
    expect(screen.getByRole("button", { name: "Plan" })).toHaveTextContent(
      "In my plan",
    );
  });

  test("In my plan pins the Topic", async () => {
    renderControls(null);
    await choose("In my plan");
    await waitFor(() =>
      expect(setTopicChoice).toHaveBeenCalledWith({
        courseId: "c1",
        topicId: "t1",
        choice: "pinned",
        reason: undefined,
      }),
    );
  });

  test("Normal clears the choice", async () => {
    renderControls("pinned");
    await choose("Normal");
    await waitFor(() =>
      expect(setTopicChoice).toHaveBeenCalledWith(
        expect.objectContaining({ choice: null }),
      ),
    );
  });

  test("Skip asks for a reason in a dialog, then skips", async () => {
    renderControls(null);
    await choose("Skip");
    expect(setTopicChoice).not.toHaveBeenCalled();
    fireEvent.change(
      await screen.findByLabelText("Reason for skipping (optional)"),
      { target: { value: "Not on my exam" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Skip Topic" }));
    await waitFor(() =>
      expect(setTopicChoice).toHaveBeenCalledWith(
        expect.objectContaining({
          choice: "skipped",
          reason: "Not on my exam",
        }),
      ),
    );
  });

  test("says the reason wasn't kept when the Brief's notes are full", async () => {
    setTopicChoice.mockResolvedValue({ ok: true, data: { reasonKept: false } });
    renderControls(null);
    await choose("Skip");
    fireEvent.click(await screen.findByRole("button", { name: "Skip Topic" }));
    expect(await screen.findByRole("status")).toHaveTextContent(
      "reason wasn't kept",
    );
  });
});

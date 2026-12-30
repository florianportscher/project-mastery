import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import type { CourseData } from "@/features/developer/types";
import { ClearView } from "./clear-view";

const clearCourseData = vi.hoisted(() => vi.fn());
vi.mock("@/features/developer/server/actions", () => ({ clearCourseData }));

const course = (stored: Partial<CourseData["stored"]>): CourseData => ({
  id: "c1",
  name: "Statistics",
  stored: {
    files: [],
    prepared: false,
    briefed: false,
    learned: false,
    read: true,
    ...stored,
  },
});
const button = (name: string) => screen.getByRole("button", { name });

beforeEach(() => {
  clearCourseData.mockReset().mockResolvedValue({ ok: true, data: undefined });
});

test("clearing asks first, names the course and clears only what was chosen", async () => {
  render(
    <ClearView courses={[course({ files: ["map.json"], prepared: true })]} />,
  );
  expect(button("Clear: Plan and briefing")).toBeDisabled();

  fireEvent.click(button("Clear: Topics"));
  expect(screen.getByRole("alertdialog")).toHaveTextContent("In “Statistics”");
  expect(clearCourseData).not.toHaveBeenCalled();

  fireEvent.click(button("Delete"));
  await waitFor(() =>
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument(),
  );
  expect(clearCourseData).toHaveBeenCalledExactlyOnceWith({
    courseId: "c1",
    what: "topics",
  });
});

test("a refusal stays in the dialog with its reason", async () => {
  clearCourseData.mockResolvedValue({ ok: false, message: "Wait." });
  render(<ClearView courses={[course({})]} />);
  fireEvent.click(button("Clear: Text of the materials"));
  fireEvent.click(button("Delete"));
  expect(await screen.findByRole("alert")).toHaveTextContent("Wait.");
});

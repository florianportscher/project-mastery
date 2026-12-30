import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import type { RunTopics } from "@/features/developer/types";
import { TopicsView } from "./topics-view";

vi.mock("@/features/courses", () => ({ MaterialViewer: () => null }));

const topic = (id: string, title: string) =>
  ({ id, title, sections: ["S2"] }) as RunTopics["topics"][number];
const entry = (id: string, kind: string, title: string) => ({
  id,
  kind,
  title,
  about: `About ${title}`,
  parts: [],
  pageFrom: 1,
  pageTo: 1,
});
const mean = topic("t1", "Mean");
const materials = [
  {
    id: "D1",
    materialId: "m1",
    name: "Script",
    topics: [mean],
    entries: [
      { entry: entry("S1", "information", "Agenda"), topics: [] },
      { entry: entry("S2", "lecture", "Averages"), topics: [mean] },
      { entry: entry("T1", "exam", "The old exam task"), topics: [mean] },
    ],
  },
] as unknown as RunTopics["materials"];

beforeEach(() => localStorage.clear());

test("a task is covered with its title and topic until everything is uncovered", () => {
  render(
    <TopicsView
      topics={{ runId: "r", courseName: "C", topics: [mean], materials }}
    />,
  );
  const cover = (text: string) =>
    screen.getByText(text).closest("details.border-dashed");
  expect(cover("The old exam task")).toHaveTextContent("Exam T1 is covered.");
  expect(cover("Averages")).toBeNull();
  expect(cover("Agenda")).toBeNull();
  expect(screen.getByText("not used for the topics")).toBeInTheDocument();
  expect(
    screen.getAllByRole("link", { name: /Mean/, hidden: true }),
  ).toHaveLength(2);

  fireEvent.click(screen.getByRole("button", { name: "Uncover everything" }));
  expect(cover("The old exam task")).toBeNull();
});

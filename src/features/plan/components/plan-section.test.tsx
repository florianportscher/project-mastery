import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { PlanSection } from "@/features/plan/components/plan-section";

const row = (name: string, learned: boolean, goalAfter = false) => ({
  entry: {
    kcId: name,
    name,
    learned,
    priority: 3 as const,
    reason: "In 2 old exam tasks",
    oldExamTasks: 2,
    otherTasks: 0,
  },
  level: learned ? "Alone" : "New",
  goalAfter,
});

test("only the next three ideas are open; the rest and the goal unfold", () => {
  render(
    <PlanSection
      heading="Learn first"
      why="Asked in two or more old exam tasks"
      goal="Your goal is roughly here"
      rows={[
        row("A", true),
        row("B", false),
        row("C", false),
        row("D", false),
        row("E", false, true),
      ]}
    />,
  );
  const names = () =>
    screen.getAllByRole("listitem").map((li) => li.textContent?.[0]);
  expect(names()).toEqual(["B", "C", "D"]);
  expect(screen.queryByRole("separator")).toBeNull();

  fireEvent.click(
    screen.getByRole("button", { name: "Show all 5 ideas, with your goal" }),
  );
  expect(names()).toEqual(["A", "B", "C", "D", "E"]);
  expect(screen.getByRole("separator")).toHaveTextContent(
    "Your goal is roughly here",
  );
});

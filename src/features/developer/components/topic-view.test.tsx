import { render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import type { TopicStory } from "@/features/developer/types";
import { TopicView } from "./topic-view";

vi.mock("@/features/courses", () => ({ MaterialViewer: () => null }));

test("a topic names its drafts, also when the join isn't in the record", () => {
  const topic = {
    id: "t1",
    title: "Mean",
    question: "What is typical?",
    ability: "",
    confusedWith: "",
    weight: "high",
    buildsOn: [],
    sections: [],
    tasks: [],
  };
  const draft = { call: "c1", title: "Averages", sections: ["S1"] };
  const story = {
    runId: "r",
    courseName: "C",
    topics: [topic],
    materials: [],
    topic,
    origin: {
      listedBy: {},
      drafts: [
        { ...draft, key: "a1" },
        { ...draft, key: null, sections: [] },
      ],
      joins: [],
      placedBy: {},
      madeBy: null,
    },
  } as unknown as TopicStory;
  render(<TopicView story={story} />);

  const [first, second] = screen.getAllByRole("listitem");
  expect(first).toHaveTextContent("Draft a1: Averages (S1)");
  expect(second).toHaveTextContent("Draft: Averages (without a section)");
  expect(
    screen.getAllByRole("link", { name: "The call that made it" })[0],
  ).toHaveAttribute("href", "/developer/calls/c1");
});

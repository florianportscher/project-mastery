import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import type { RunTopics } from "@/features/developer/types";
import { TopicView } from "./topic-view";
import { TopicsView } from "./topics-view";

vi.mock("@/features/courses", () => ({ MaterialViewer: () => null }));

/** One lecture with a topic, a question and its solution. */
const at = (from: number) => ({
  document: "D1",
  from,
  to: from,
  pageFrom: from,
  pageTo: from,
});
const topic = {
  id: "t1",
  part: "P1",
  title: "Mean",
  question: "What is typical?",
  terms: ["average"],
  places: [at(2)],
  needs: [],
};
const question = {
  id: "q1",
  part: "P1",
  label: "Problem 1",
  asks: "The old exam task",
  points: 5,
  place: at(3),
  topic: "t1",
  announced: null,
  solutions: [at(4)],
};
const part = {
  id: "P1",
  title: "Lecture 1",
  kind: "teaching" as const,
  place: { ...at(1), to: 4 },
  aside: [{ place: at(1), why: "organisation" }],
  printed: "",
  plan: "",
  gone: false,
  copies: [],
  repeats: null,
  calls: { find_parts: ["c1"], cut_topics: ["c2", "c3"], list_tasks: ["c4"] },
};
const passage = (number: number, label: string, markdown: string) => ({
  id: `D1.${number}`,
  document: "D1",
  number,
  documentName: "Script",
  pageFrom: number,
  pageTo: number,
  heading: `Heading ${number}`,
  label,
  markdown,
});
const document = { id: "D1", materialId: "m1", name: "Script" };
const topics: RunTopics = {
  runId: "r",
  courseName: "C",
  map: {
    documents: [document],
    parts: [part],
    topics: [topic],
    questions: [question],
    announced: [{ id: "a1", title: "Lecture 9", after: null }],
    calls: { join_parts: ["c9"] },
  },
  materials: [
    {
      ...document,
      parts: [
        {
          part,
          rows: [
            { kind: "aside", ...part.aside[0]!, passages: [] },
            {
              kind: "topic",
              place: at(2),
              topic,
              passages: [
                passage(2, "content", "The mean is typical."),
                passage(2, "exercise", "An exercise."),
              ],
            },
            {
              kind: "question",
              place: at(3),
              question,
              topic,
              announced: null,
              passages: [],
            },
            { kind: "solution", place: at(4), of: [question], passages: [] },
          ],
        },
      ],
    },
  ],
};

beforeEach(() => localStorage.clear());

test("every piece of a Material says where it went, and a question is covered", () => {
  render(<TopicsView topics={topics} />);
  const cover = (text: string) =>
    screen.getByText(text, { exact: false }).closest("details.border-dashed");
  expect(cover("The old exam task")).toHaveTextContent("Question is covered.");
  expect(cover("Heading 2")).toBeNull();
  expect(screen.getByText("organisation")).toBeInTheDocument();
  expect(screen.getByText("Solution of 1 question")).toBeInTheDocument();
  expect(screen.getByText(/not uploaded/)).toHaveTextContent("Lecture 9");
  expect(
    screen.getAllByRole("link", { name: /Mean/, hidden: true }),
  ).toHaveLength(2);

  fireEvent.click(screen.getByRole("button", { name: "Uncover everything" }));
  expect(cover("The old exam task")).toBeNull();
});

test("a topic shows its passages and questions with the calls behind them", () => {
  render(<TopicView topics={topics} topicId="t1" />);

  const passages = within(screen.getByRole("list", { name: "Passages" }));
  expect(passages.getByText("The mean is typical.")).toBeInTheDocument();
  expect(
    passages.getByText("An exercise.").closest("details.border-dashed"),
  ).toHaveTextContent("Exercise is covered.");
  const links = passages.getAllByRole("link");
  expect(links.map((link) => link.getAttribute("href"))).toEqual([
    "/developer/calls/c2",
    "/developer/calls/c3",
    "/developer/calls/c1",
  ]);
  expect(
    screen.getByRole("link", { name: /put all topics in order/ }),
  ).toHaveAttribute("href", "/developer/calls/c9");

  const questions = screen.getByRole("list", { name: "Questions" });
  expect(questions).toHaveTextContent("5 points, with a printed solution");
  expect(
    within(questions).getByRole("link", { name: "The call that listed it" }),
  ).toHaveAttribute("href", "/developer/calls/c4");
});

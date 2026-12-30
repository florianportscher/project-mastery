import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import type { StudyState } from "@/features/tutoring/types";
import { Study } from "./study";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));
const actions = vi.hoisted(() => ({
  prepareCourse: vi.fn(),
  openBriefing: vi.fn(),
  sendMessage: vi.fn(),
  retryReply: vi.fn(),
  confirmPlan: vi.fn(),
}));
vi.mock("@/features/tutoring/server/actions", () => actions);

// The page takes only its paths, not the viewer that opens a Material.
vi.mock("@/features/courses", () => ({
  topicPath: (courseId: string, topicId: string) =>
    `/courses/${courseId}/topics/${topicId}`,
}));

// jsdom doesn't scroll.
Element.prototype.scrollIntoView = vi.fn();

beforeEach(() => {
  for (const action of Object.values(actions)) {
    action.mockReset().mockResolvedValue({ ok: true, data: undefined });
  }
});

const none: StudyState = {
  preparation: { status: "none" },
  notIncluded: [],
  hasOldExam: false,
  topics: [],
  nextTopicId: null,
  plan: null,
  briefing: null,
};
const topic = {
  id: "t1",
  title: "Mean",
  question: "What is typical?",
  weight: "high",
  examShare: 0,
  hasMaterial: true,
  mode: null,
  step: null,
};
const ready: StudyState = {
  ...none,
  preparation: { status: "ready" },
  topics: [topic],
};
const plan = {
  examDate: "2027-03-01",
  hoursPerWeek: 6,
  goal: "Pass",
  confirmed: false,
  kept: ["Exam 2025"],
};
const show = (
  state: Partial<StudyState>,
  materials = { parsed: 2, running: 0, failed: 0 },
) =>
  render(
    <Study
      course={{ id: "c1", name: "Statistics" }}
      materialsHref="/m"
      materials={materials}
      state={{ ...none, ...state }}
    />,
  );
const button = (name: string) => screen.getByRole("button", { name });

test("without Materials the way leads to them, and while they are read it waits", () => {
  const { unmount } = show({}, { parsed: 0, running: 0, failed: 0 });
  expect(screen.getByRole("link", { name: "Go to materials" })).toBeVisible();
  unmount();
  show({}, { parsed: 1, running: 2, failed: 0 });
  expect(screen.getByText(/1 of 3 read/)).toBeVisible();
  expect(screen.queryByRole("button", { name: "Prepare" })).toBeNull();
});

test("preparing says what will be missing, and what went wrong", async () => {
  actions.prepareCourse.mockResolvedValue({ ok: false, message: "Not now." });
  const { unmount } = show({}, { parsed: 2, running: 0, failed: 1 });
  expect(screen.getByText(/One material could not be read/)).toBeVisible();
  fireEvent.click(button("Prepare"));
  expect(await screen.findByRole("alert")).toHaveTextContent("Not now.");
  unmount();
  show({ preparation: { status: "failed", failure: "The limit is reached." } });
  expect(screen.getByText(/The limit is reached/)).toBeVisible();
  expect(button("Try again")).toBeEnabled();
});

test("topics show their share of the old exams, or their weight without one", () => {
  show({
    ...ready,
    topics: [
      { ...topic, examShare: 40, mode: "in depth", hasMaterial: false },
      { ...topic, id: "t2", title: "2. The $x$ mode", mode: "left out" },
    ],
    notIncluded: ["Slides 9"],
  });
  const [first, second] = within(
    screen.getByRole("list", { name: "Topics" }),
  ).getAllByRole("listitem");
  expect(first).toHaveTextContent("40% of the points in your old exams");
  expect(first).not.toHaveTextContent("in depth");
  expect(first).toHaveTextContent("no material yet");
  expect(second).not.toHaveTextContent("no material yet");
  expect(second).toHaveTextContent("Important for the exam");
  expect(second).toHaveTextContent("left out");
  expect(second).toHaveTextContent("2. The");
  expect(second!.querySelector(".katex")).not.toBeNull();
  expect(screen.getByText(/Not part of these topics yet/)).toHaveTextContent(
    "Slides 9",
  );
});

test("an answer is sent once, and stays in the field when it fails", async () => {
  actions.sendMessage.mockResolvedValue({ ok: false, message: "Too busy." });
  show({
    ...ready,
    briefing: { working: false, chat: [{ from: "tutor", text: "When?" }] },
  });
  const field = screen.getByRole("textbox", { name: "Your answer" });
  fireEvent.change(field, { target: { value: "In March" } });
  fireEvent.keyDown(field, { key: "Enter" });
  fireEvent.keyDown(field, { key: "Enter" });
  expect(actions.sendMessage).toHaveBeenCalledExactlyOnceWith({
    courseId: "c1",
    text: "In March",
  });
  expect(await screen.findByRole("alert")).toHaveTextContent("Too busy.");
  expect(field).toHaveValue("In March");

  actions.sendMessage.mockResolvedValue({ ok: true, data: undefined });
  await waitFor(() => expect(button("Send")).toBeEnabled());
  fireEvent.click(button("Send"));
  await waitFor(() => expect(field).toHaveValue(""));
});

test("while the tutor replies nothing can be sent or confirmed", () => {
  show({ ...ready, plan, briefing: { working: true, chat: [] } });
  expect(screen.getByText("Your tutor is thinking")).toBeVisible();
  expect(button("Send")).toBeDisabled();
  expect(button("Confirm this plan")).toBeDisabled();
});

test("a reply that failed can be asked for again", async () => {
  show({
    ...ready,
    briefing: { working: false, chat: [{ from: "app", text: "No reply." }] },
  });
  expect(screen.getByRole("alert")).toHaveTextContent("No reply.");
  fireEvent.click(button("Try again"));
  expect(actions.retryReply).toHaveBeenCalledOnce();
});

test("the plan shows its facts, is confirmed, and can be changed later", async () => {
  const briefing = { working: false, chat: [] };
  const { unmount } = show({ ...ready, plan, briefing });
  const card = screen.getByRole("region", { name: "Your plan" });
  expect(card).toHaveTextContent("March 1, 2027");
  expect(card).toHaveTextContent("6 hours a week");
  expect(card).toHaveTextContent("Kept for the endExam 2025");
  fireEvent.click(button("Confirm this plan"));
  expect(actions.confirmPlan).toHaveBeenCalledOnce();
  unmount();

  show({ ...ready, plan: { ...plan, confirmed: true, kept: [] }, briefing });
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(screen.getByText("Nothing")).toBeVisible();
  fireEvent.click(button("Change the plan"));
  expect(actions.openBriefing).toHaveBeenCalledOnce();
});

test("with a confirmed plan the next topic is offered, and each links to its page", () => {
  const topics = [
    { ...topic, step: "solved" as const },
    { ...topic, id: "t2", title: "Mode", step: "chapter" as const },
  ];
  const confirmed = { ...plan, confirmed: true };
  const { unmount } = show({
    ...ready,
    topics,
    plan: confirmed,
    nextTopicId: "t2",
  });
  const next = screen.getByRole("region", { name: "Next topic" });
  expect(next).toHaveTextContent("Go on with: topic 2Mode");
  expect(within(next).getByRole("link", { name: "Go on" })).toHaveAttribute(
    "href",
    "/courses/c1/topics/t2",
  );
  expect(screen.getByRole("link", { name: "Mean" })).toHaveAttribute(
    "href",
    "/courses/c1/topics/t1",
  );
  expect(screen.getByText("solved")).toBeVisible();
  unmount();

  show({ ...ready, topics, plan: confirmed });
  expect(screen.getByText(/gone through all topics/)).toBeVisible();
});

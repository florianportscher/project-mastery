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

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push }),
}));
const actions = vi.hoisted(() => ({
  prepareCourse: vi.fn(),
  openBriefing: vi.fn(),
  sendMessage: vi.fn(),
  retryReply: vi.fn(),
  confirmPlan: vi.fn(),
  waitForFiles: vi.fn(),
  changeTopics: vi.fn(),
}));
vi.mock("@/features/tutoring/server/actions", () => actions);

// The page takes only its paths, not the viewer that opens a Material.
vi.mock("@/features/courses", () => ({
  coursePath: (courseId: string) => `/courses/${courseId}`,
  materialsPath: (courseId: string) => `/courses/${courseId}/materials`,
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
  preparation: { status: "none", startsAt: null, hasTopics: false },
  changes: { added: [], deleted: [], unreadable: [] },
  hasOldExam: false,
  hasSheet: false,
  sections: [],
  uncovered: 0,
  nextTopicId: null,
  plan: null,
  briefing: null,
};
const topic = {
  id: "t1",
  title: "Mean",
  question: "What is typical?",
  asked: null,
  foundation: null,
  mode: null,
  step: null,
  hasNewMaterial: false,
};
const lecture = {
  id: "P1",
  title: "Lecture 1",
  file: { name: "Script" },
  asked: null,
  topics: [topic],
};
const ready: StudyState = {
  ...none,
  preparation: { status: "ready", hasTopics: true },
  sections: [lecture],
};
const plan = {
  examDate: "2027-03-01",
  hoursPerWeek: 6,
  goal: "Pass",
  confirmed: false,
  kept: ["Exam 2025"],
  notRelevant: ["Sheet 1"],
  exercises: [
    { name: "Sheets", count: 4, counts: "fully" },
    { name: "Quick checks", count: 9, counts: "a little, but 1 of them fully" },
  ],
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
  show({
    preparation: {
      status: "failed",
      failure: "The limit is reached.",
      hasTopics: false,
    },
  });
  expect(screen.getByText(/The limit is reached/)).toBeVisible();
  expect(button("Try again")).toBeEnabled();
});

test("the countdown can be cut short or stopped", async () => {
  const startsAt = new Date(Date.now() + 40_000).toISOString();
  show({ preparation: { status: "none", startsAt, hasTopics: false } });
  expect(await screen.findByText(/starts in (40|39) seconds/)).toBeVisible();
  fireEvent.click(button("Start now"));
  expect(actions.prepareCourse).toHaveBeenCalledOnce();
  await waitFor(() => expect(button("Start now")).toBeEnabled());

  fireEvent.click(button("Wait, more files are coming"));
  await waitFor(() => expect(push).toHaveBeenCalledWith("/m"));
  expect(actions.waitForFiles).toHaveBeenCalledOnce();
});

test("topics stand under their lecture with how often they are asked", () => {
  show({
    ...ready,
    hasOldExam: true,
    sections: [
      {
        ...lecture,
        topics: [
          {
            ...topic,
            asked: { exams: 3, ofExams: 4, exercises: 5, small: 2 },
            mode: "in depth",
          },
          {
            ...topic,
            id: "t2",
            title: "2. The $x$ mode",
            asked: { exams: 0, ofExams: 4, exercises: 0, small: 0 },
          },
        ],
      },
      {
        id: "a1",
        title: "Lecture 2",
        file: "announced",
        asked: { exams: 1, ofExams: 4, exercises: 0, small: 0 },
        topics: [],
      },
      {
        ...lecture,
        id: "P2",
        title: "Slides 3",
        file: { name: "Slides 3" },
        topics: [
          {
            ...topic,
            id: "t3",
            title: "Last",
            asked: { exams: 0, ofExams: 4, exercises: 1, small: 0 },
            mode: "left out",
          },
        ],
      },
    ],
    uncovered: 2,
    changes: { added: ["Slides 9"], deleted: [], unreadable: [] },
  });
  const [first, second, third] = [
    ...screen.getByRole("list", { name: "Topics" }).children,
  ] as [HTMLElement, HTMLElement, HTMLElement];
  expect(first).toHaveTextContent(/^Lecture 1Script/);
  expect(first).toHaveTextContent(
    "In 3 of 4 old exams · 5 exercises · 2 small ones",
  );
  expect(first).not.toHaveTextContent("in depth");
  expect(first).toHaveTextContent("Not in the old exams");
  expect(first.querySelector(".katex")).not.toBeNull();
  expect(second).toHaveTextContent(
    "Lecture 2no material yetIn 1 of 4 old exams",
  );
  // The name of its file says nothing new, and the numbers go on.
  expect(third).toHaveTextContent(/^Slides 33Last/);
  expect(third).toHaveTextContent("Not in the old exams · 1 exercise");
  expect(third).toHaveTextContent("left out");
  expect(screen.getByText(/not covered by your materials/)).toHaveTextContent(
    "2 questions of your old exams are not covered by your materials.",
  );
  expect(screen.getByText(/Not in these topics yet/)).toHaveTextContent(
    "Slides 9",
  );
});

test("without an old exam nothing is said about what counts", () => {
  show(ready);
  expect(screen.getByText(/no old exam in your materials/)).toBeVisible();
  expect(screen.queryByText(/asked|exercise/)).toBeNull();
});

test("one old exam needs no number, and exercises count without any", () => {
  const asked = (
    exams: number,
    ofExams: number,
    exercises: number,
    small = 0,
  ) => ({
    ...topic,
    id: `t${exams}${ofExams}${exercises}`,
    asked: { exams, ofExams, exercises, small },
  });
  show({
    ...ready,
    sections: [
      {
        ...lecture,
        topics: [
          asked(1, 1, 0),
          asked(0, 1, 2),
          asked(0, 0, 3),
          asked(0, 0, 0, 1),
        ],
      },
    ],
  });
  expect(screen.getByText("In the old exam")).toBeVisible();
  expect(screen.getByText("Not in the old exam · 2 exercises")).toBeVisible();
  expect(screen.getByText("3 exercises")).toBeVisible();
  // A quick check alone doesn't look like a real exercise.
  expect(screen.getByText("1 small exercise")).toBeVisible();
});

test("a topic that others build on says so, with how often those are asked", () => {
  const on = (id: string, topics: number, exams: number, ofExams: number) => ({
    ...topic,
    id,
    asked: { exams: 0, ofExams, exercises: 0, small: 1 },
    foundation: { topics, asked: { exams, ofExams, exercises: 2, small: 0 } },
  });
  show({
    ...ready,
    hasOldExam: true,
    sections: [
      {
        ...lecture,
        topics: [
          on("t1", 5, 3, 3),
          on("t2", 1, 1, 1),
          on("t3", 2, 0, 3),
          topic,
        ],
      },
    ],
  });
  const texts = screen
    .getAllByText(/^Foundation/)
    .map(({ textContent }) => textContent);
  expect(texts).toEqual([
    "Foundation for 5 topics · what builds on it is in 3 of 3 old exams",
    "Foundation for 1 topic · what builds on it is in the old exam",
    // No old exam asks for what builds on it, so none is named.
    "Foundation for 2 topics",
  ]);
});

test("before planning it says that the tutor asks what is relevant", () => {
  show({ ...ready, hasOldExam: true, hasSheet: true });
  expect(
    screen.getByText(/which old exams and exercise sheets are relevant/),
  ).toBeVisible();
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
  expect(card).toHaveTextContent("Not relevantSheet 1");
  expect(card).toHaveTextContent("Sheets (4)fully");
  expect(card).toHaveTextContent(
    "Quick checks (9)a little, but 1 of them fully",
  );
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
    sections: [{ ...lecture, topics }],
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

  show({
    ...ready,
    sections: [{ ...lecture, topics }],
    plan: confirmed,
  });
  expect(screen.getByText(/gone through all topics/)).toBeVisible();
});

test("the topics stay in use while they are updated, and can't be changed then", () => {
  const { unmount } = show({
    ...ready,
    preparation: { status: "running", progress: null, hasTopics: true },
  });
  expect(screen.getByText(/You can go on meanwhile/)).toBeVisible();
  expect(screen.getByRole("link", { name: "Mean" })).toBeVisible();
  expect(
    screen.queryByRole("button", { name: /Change the topics/ }),
  ).toBeNull();
  unmount();

  show({
    ...ready,
    preparation: {
      status: "failed",
      failure: "The limit is reached.",
      hasTopics: true,
    },
    changes: { added: [], deleted: ["Script"], unreadable: [] },
  });
  expect(screen.getByRole("alert")).toHaveTextContent("The limit is reached.");
  expect(screen.getByText(/still in these topics: Script/)).toBeVisible();
  fireEvent.click(button("Try again"));
  expect(actions.prepareCourse).toHaveBeenCalledWith({ courseId: "c1" });
});

test("a file that could not be read leads to the materials, not to an update", () => {
  show({
    ...ready,
    changes: { added: [], deleted: [], unreadable: ["Solutions"] },
  });
  expect(
    screen.getByText("Could not be read, so not in these topics: Solutions."),
  ).toBeVisible();
  expect(
    screen.getByRole("link", { name: "See the materials" }),
  ).toHaveAttribute("href", "/courses/c1/materials");
  expect(
    screen.queryByRole("button", { name: "Update the topics" }),
  ).toBeNull();
});

test("a wish changes the topics of one lecture", async () => {
  show(ready);
  fireEvent.click(button("Change the topics of Lecture 1"));
  const dialog = within(screen.getByRole("dialog"));
  const send = dialog.getByRole("button", { name: "Change them" });
  expect(send).toBeDisabled();
  fireEvent.change(dialog.getByRole("textbox"), {
    target: { value: "Split the first" },
  });
  fireEvent.click(send);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(actions.changeTopics).toHaveBeenCalledExactlyOnceWith({
    courseId: "c1",
    partId: "P1",
    wish: "Split the first",
  });
});

test("the list says what is new and what is gone", () => {
  show({
    ...ready,
    sections: [
      { ...lecture, topics: [{ ...topic, hasNewMaterial: true }] },
      { ...lecture, id: "P2", file: "deleted" },
    ],
  });
  const [first, second] = [
    ...screen.getByRole("list", { name: "Topics" }).children,
  ];
  expect(first).toHaveTextContent("new material");
  expect(second).toHaveTextContent("file deleted");
  expect(screen.getAllByRole("button", { name: /Change the/ })).toHaveLength(1);
});

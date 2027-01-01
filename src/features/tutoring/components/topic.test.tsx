import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { chapterPassages } from "@/features/tutoring/domain/chapter";
import type { TaskView, TopicState } from "@/features/tutoring/types";
import { Topic } from "./topic";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));
const actions = vi.hoisted(() => ({
  startTopic: vi.fn(),
  answerTask: vi.fn(),
  requestChapter: vi.fn(),
  retryTopic: vi.fn(),
  beginExplaining: vi.fn(),
  readAgain: vi.fn(),
  requestTask: vi.fn(),
  giveUpTask: vi.fn(),
  noteChapterOpened: vi.fn(),
  leaveTopic: vi.fn(),
  askTutor: vi.fn(),
  retryQuestion: vi.fn(),
  markPassage: vi.fn(),
  markMaterialSeen: vi.fn(),
}));
vi.mock("@/features/tutoring/server/actions", () => actions);
vi.mock("@/features/courses", () => ({
  coursePath: () => "/course",
  materialsPath: () => "/materials",
  topicPath: (_: string, topicId: string) => `/topics/${topicId}`,
  MaterialPicture: ({ label }: { label: string }) => (
    <span role="img" aria-label={label} />
  ),
  MaterialViewer: ({
    material,
    page,
  }: {
    material: { name: string } | null;
    page?: number;
  }) => material && <p>{`Opened ${material.name} at ${page}`}</p>,
}));

beforeEach(() => {
  for (const action of Object.values(actions)) {
    action.mockReset().mockResolvedValue({ ok: true, data: undefined });
  }
});

const fresh: TopicState = {
  title: "Mean",
  question: "What is typical?",
  number: 3,
  count: 9,
  canStart: true,
  step: null,
  working: false,
  progress: null,
  failure: null,
  tasks: [],
  questions: { working: false, chat: [] },
  chapter: null,
  guide: null,
  documents: [{ materialId: "m1", name: "Script", closedPages: [] }],
  next: { id: "t4", title: "Mode" },
  newPages: [],
  isGone: false,
};
const task: TaskView = {
  id: "task-1",
  kind: "try",
  text: "Compute it.",
  source: null,
  answer: null,
  verdict: null,
  figures: [],
  feedback: null,
  helped: false,
  earlier: [],
  isGivenUp: false,
  solution: null,
};
const show = (state: Partial<TopicState>) =>
  render(<Topic courseId="c1" topicId="t3" state={{ ...fresh, ...state }} />);
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const topic = { courseId: "c1", topicId: "t3" };

const CHAPTER = `# The mean

It is $\\bar x$. [[Script p. 5]] [[Secret p. 1]]

:::ask Why?
Because.
:::

\`\`\`draw bars
bar: Ana | 2
bar: Ben | -1
\`\`\`

[[show: Script p. 5]]

Doubtful. [[uncertain]]`;
const reading: Partial<TopicState> = {
  step: "chapter",
  chapter: {
    passages: chapterPassages(CHAPTER),
    notes: [
      {
        passage: "# The mean",
        mark: "wrong",
        note: "Which?",
        reply: "It is right.",
        changed: false,
      },
    ],
    figures: [{ document: "Script", page: 5, materialId: "m1", pictures: [] }],
  },
};

test("a topic begins with a task or with the chapter", () => {
  show({});
  fireEvent.click(button("Give me a task"));
  expect(actions.startTopic).toHaveBeenCalledExactlyOnceWith({
    ...topic,
    with: "try",
  });
});

test("says what is missing before a topic can begin", () => {
  show({ canStart: false });
  expect(screen.getByRole("link", { name: "Go to your plan" })).toBeVisible();
});

test("an answer is sent once and stays in the field when that fails", async () => {
  actions.answerTask.mockResolvedValue({ ok: false, message: "Too busy." });
  show({ step: "try", tasks: [task] });
  const check = button("Check my answer");
  expect(check).toBeDisabled();
  const field = screen.getByRole("textbox", { name: "Your answer" });
  fireEvent.change(field, { target: { value: "2" } });
  fireEvent.click(check);
  fireEvent.click(check);
  expect(actions.answerTask).toHaveBeenCalledExactlyOnceWith({
    ...topic,
    taskId: "task-1",
    answer: "2",
  });
  expect(await screen.findByRole("alert")).toHaveTextContent("Too busy.");
  expect(field).toHaveValue("2");
});

test("shows the feedback while the chapter is written", () => {
  show({
    step: "chapter",
    working: true,
    progress: "Planning and calculating",
    tasks: [
      { ...task, answer: "4", verdict: "wrong", feedback: "Not the sum." },
    ],
  });
  expect(screen.getByText("Not solved")).toBeVisible();
  expect(screen.getByText("Not the sum.")).toBeVisible();
  expect(screen.getByText(/Planning and calculating/)).toBeVisible();
  expect(screen.queryByRole("textbox", { name: "Your answer" })).toBeNull();
});

test("a solved topic leads on, and its chapter can still be read", () => {
  show({
    step: "solved",
    tasks: [{ ...task, answer: "2", verdict: "correct", feedback: "Right." }],
  });
  expect(screen.getByRole("link", { name: "Next topic" })).toHaveAttribute(
    "href",
    "/topics/t4",
  );
  fireEvent.click(button("Read the chapter anyway"));
  expect(actions.requestChapter).toHaveBeenCalledOnce();
});

test("work that failed can be done again", () => {
  show({ step: "chapter", failure: "The limit is reached." });
  expect(screen.getByRole("alert")).toHaveTextContent("The limit is reached.");
  fireEvent.click(button("Try again"));
  expect(actions.retryTopic).toHaveBeenCalledExactlyOnceWith(topic);
});

test("a chapter shows formulas, drawings, figures, doubts and notes", () => {
  show(reading);
  const chapter = screen.getByRole("article", { name: "Chapter" });
  expect(chapter.querySelector(".katex")).not.toBeNull();
  expect(chapter).toHaveTextContent("Ana2");
  expect(
    within(chapter).getByRole("img", { name: "Script p. 5" }),
  ).toBeVisible();
  expect(chapter).toHaveTextContent("not sure about this passage");
  expect(chapter).not.toHaveTextContent("uncertain");
  expect(chapter).toHaveTextContent("You: Wrong. Which?Left as it is");
  expect(chapter).not.toHaveTextContent(":::");

  // Only a Material that is open to the chapter can be opened from it.
  expect(screen.queryByRole("button", { name: "Secret p. 1" })).toBeNull();
  fireEvent.click(screen.getAllByRole("button", { name: "Script p. 5" })[0]!);
  expect(screen.getByText("Opened Script at 5")).toBeVisible();
});

test("a passage is marked with two clicks and an optional note", async () => {
  show(reading);
  const passage = screen.getAllByRole("button", {
    name: "Something is off here",
  })[1]!;
  fireEvent.click(passage);
  fireEvent.change(screen.getByRole("textbox", { name: "Note" }), {
    target: { value: "What is x?" },
  });
  fireEvent.click(button("Unclear"));
  expect(actions.markPassage).toHaveBeenCalledExactlyOnceWith({
    ...topic,
    passage: "It is $\\bar x$. [[Script p. 5]] [[Secret p. 1]]",
    mark: "unclear",
    note: "What is x?",
  });
  await waitFor(() =>
    expect(
      screen.queryByRole("group", { name: "What is off here" }),
    ).toBeNull(),
  );
});

test("while a passage is changed the rest can be read, not marked", () => {
  show({ ...reading, working: true });
  expect(screen.getByText(/You can read on/)).toBeVisible();
  for (const mark of screen.getAllByRole("button", {
    name: "Something is off here",
  })) {
    expect(mark).toBeDisabled();
  }
  expect(button("I have read it")).toBeDisabled();
});

test("a task that needs a figure shows it under its text", () => {
  show({
    step: "try",
    tasks: [
      {
        ...task,
        figures: [
          { document: "Script", page: 5, materialId: "m1", pictures: [] },
        ],
      },
    ],
  });

  const card = within(screen.getByRole("region", { name: "Task" }));
  expect(card.getByRole("img", { name: "Script p. 5" })).toBeVisible();
});

test("new pages can be opened and be ticked off, and gone ones are named", () => {
  show({
    step: "read",
    isGone: true,
    newPages: [
      { materialId: "m1", name: "Slides 9", page: 4, pages: "p. 4-6" },
    ],
  });
  fireEvent.click(button("Slides 9, p. 4-6"));
  expect(screen.getByText("Opened Slides 9 at 4")).toBeVisible();
  fireEvent.click(button("I have seen it"));
  expect(actions.markMaterialSeen).toHaveBeenCalledWith(topic);
  expect(screen.getByText(/What you did here stays/)).toBeVisible();
});

const reply = { from: "tutor" as const, text: "Add them. [[Script p. 5]]" };

test("a question goes to the tutor, whose reply opens the pages it names", async () => {
  Element.prototype.scrollIntoView = vi.fn();
  const { rerender } = show({});
  const field = screen.getByRole("textbox", { name: "Your question" });
  fireEvent.change(field, { target: { value: "Why?" } });
  fireEvent.keyDown(field, { key: "Enter" });
  await waitFor(() => expect(field).toHaveValue(""));
  expect(actions.askTutor).toHaveBeenCalledExactlyOnceWith({
    ...topic,
    text: "Why?",
  });
  const chat = [{ from: "student" as const, text: "Why?" }, reply];
  rerender(
    <Topic
      {...topic}
      state={{ ...fresh, questions: { working: false, chat } }}
    />,
  );
  fireEvent.click(await screen.findByRole("button", { name: "Script p. 5" }));
  expect(screen.getByText("Opened Script at 5")).toBeVisible();
});

test("a reply that failed can be asked for again", async () => {
  Element.prototype.scrollIntoView = vi.fn();
  show({
    questions: {
      working: false,
      chat: [
        { from: "student", text: "Why?" },
        { from: "app", text: "The reply did not arrive." },
      ],
    },
  });
  fireEvent.click(button("Try again"));
  await waitFor(() =>
    expect(actions.retryQuestion).toHaveBeenCalledWith(topic),
  );
});

test("says before the first question that it makes the task one with help", () => {
  const warning = /it counts as solved with help/;
  const { unmount } = show({ step: "try", tasks: [task] });
  expect(screen.getByText(warning)).toBeVisible();
  unmount();
  show({ step: "try", tasks: [{ ...task, helped: true }] });
  expect(screen.queryByText(warning)).toBeNull();
});

test("a task solved with help doesn't finish the topic", async () => {
  show({
    step: "helped",
    tasks: [{ ...task, answer: "2", verdict: "correct", helped: true }],
  });
  expect(screen.getByText("Solved with help")).toBeVisible();
  expect(screen.getByText(/this topic isn't finished yet/)).toBeVisible();
  expect(screen.getByRole("link", { name: "Next topic" })).toBeVisible();
  fireEvent.click(button("Read the chapter"));
  await waitFor(() =>
    expect(actions.requestChapter).toHaveBeenCalledWith(topic),
  );
});

test("a topic without pages can be asked about but not begun", () => {
  show({ isGone: true });
  expect(screen.queryByRole("button", { name: "Give me a task" })).toBeNull();
  expect(screen.getByRole("textbox", { name: "Your question" })).toBeVisible();
});

const practise: TaskView = { ...task, id: "task-2", kind: "practise" };
const explaining: TaskView = {
  ...task,
  id: "said",
  kind: "explain",
  text: "What is typical?",
};
const isChapterThere = () =>
  screen.queryByRole("article", { name: "Chapter" }) !== null;

test("the chapter is gone while the Student explains it", async () => {
  const { unmount } = show(reading);
  fireEvent.click(button("I have read it"));
  await waitFor(() => expect(actions.beginExplaining).toHaveBeenCalledOnce());
  unmount();

  show({
    ...reading,
    step: "explain",
    tasks: [
      {
        ...explaining,
        earlier: [
          {
            answer: "The sum",
            verdict: "wrong",
            feedback: "And with 4 and 6?",
          },
        ],
      },
    ],
  });
  expect(isChapterThere()).toBe(false);
  expect(screen.getByText("The sum")).toBeVisible();
  expect(screen.getByRole("status")).toHaveTextContent("And with 4 and 6?");
  fireEvent.click(button("Skip it, give me a task"));
  await waitFor(() => expect(actions.requestTask).toHaveBeenCalledOnce());
});

test("an open task says that the chapter is help, and counts it before it opens", async () => {
  show({ ...reading, step: "practise", tasks: [practise] });
  expect(isChapterThere()).toBe(false);
  expect(
    screen.getAllByText(/counts as solved with help/).length,
  ).toBeGreaterThan(0);

  fireEvent.click(button("Open the chapter"));

  await waitFor(() => expect(isChapterThere()).toBe(true));
  expect(actions.noteChapterOpened).toHaveBeenCalledExactlyOnceWith(topic);
});

test("the chapter stays shut while an answer to the task is checked", () => {
  show({
    ...reading,
    step: "practise",
    working: true,
    tasks: [{ ...practise, answer: "2" }],
  });
  expect(button("Open the chapter")).toBeDisabled();
});

test("leaving a task open is no way around that", () => {
  show({ ...reading, step: "read", tasks: [practise] });
  expect(isChapterThere()).toBe(false);
  expect(button("Go on with your task")).toBeVisible();
});

test("a wrong answer can be corrected, or the solution be shown", async () => {
  const wrong = {
    ...practise,
    helped: true,
    earlier: [
      { answer: "4", verdict: "wrong" as const, feedback: "Not the sum." },
    ],
  };
  show({ step: "practise", tasks: [wrong] });
  expect(screen.getByText("Not the sum.")).toBeVisible();
  expect(screen.getByRole("textbox", { name: "Your answer" })).toBeVisible();
  fireEvent.click(button(/show me the solution/));
  await waitFor(() =>
    expect(actions.giveUpTask).toHaveBeenCalledWith({
      ...topic,
      taskId: "task-2",
    }),
  );
});

test("a task that was given up shows its solution and offers another", async () => {
  show({
    step: "practise",
    tasks: [{ ...practise, isGivenUp: true, solution: "Add and halve." }],
  });
  expect(screen.getByText("Add and halve.")).toBeVisible();
  expect(screen.queryByRole("textbox", { name: "Your answer" })).toBeNull();
  fireEvent.click(button("Give me another task"));
  await waitFor(() => expect(actions.requestTask).toHaveBeenCalledOnce());
});

test("what was said to the explanation can be read while a task is looked for", () => {
  show({
    ...reading,
    step: "practise",
    working: true,
    tasks: [
      {
        ...explaining,
        answer: "x",
        verdict: "correct",
        feedback: "That's it.",
      },
    ],
  });
  expect(screen.getByText("That's it.")).toBeVisible();
  expect(screen.getByText("Your tutor is working")).toBeVisible();
});

test.each([
  ["explain", explaining, ["Read the chapter again", "Leave it for now"]],
  ["practise", practise, ["Leave it for now"]],
] as const)(
  "an answer at the step %s that can't be checked is no dead end",
  (step, asked, ways) => {
    show({
      ...reading,
      step,
      failure: "The limit is reached.",
      tasks: [{ ...asked, answer: "x" }],
    });
    for (const way of ways) expect(button(way)).toBeEnabled();
    if (step === "practise") expect(button("Open the chapter")).toBeEnabled();
  },
);

test("a task that was left is solved or given up before a chapter is written", () => {
  show({ step: "read", tasks: [practise] });
  expect(button("Go on with your task")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Read the chapter" })).toBeNull();
});

test("a note on a passage that failed leaves every way open", () => {
  show({
    ...reading,
    step: "helped",
    failure: "The limit is reached.",
    tasks: [{ ...practise, answer: "2", verdict: "correct", helped: true }],
  });
  expect(button("Give me another task")).toBeEnabled();
  expect(screen.getByRole("link", { name: "Next topic" })).toBeVisible();
});

test("questions stand beside the field so that no part is forgotten", () => {
  show({
    ...reading,
    step: "explain",
    guide: { isOverview: false, questions: ["What goes in?", "What for?"] },
    tasks: [explaining],
  });
  const along = screen.getByRole("list", {
    name: "Questions to explain along",
  });
  expect(within(along).getAllByRole("listitem")).toHaveLength(2);
  expect(screen.getAllByRole("textbox", { name: "Your answer" })).toHaveLength(
    1,
  );
});

test("an overview that was explained is finished, and a task is a choice", async () => {
  show({
    ...reading,
    step: "solved",
    guide: { isOverview: true, questions: [] },
    tasks: [
      { ...explaining, answer: "x", verdict: "correct", feedback: "Yes." },
    ],
  });
  expect(screen.getByRole("region", { name: "Explained" })).toBeVisible();
  expect(screen.getByRole("link", { name: "Next topic" })).toBeVisible();
  fireEvent.click(button("Give me a task anyway"));
  await waitFor(() => expect(actions.requestTask).toHaveBeenCalledWith(topic));
});

test("giving up a task leaves an explained overview finished", () => {
  show({
    ...reading,
    step: "practise",
    guide: { isOverview: true, questions: [] },
    tasks: [
      { ...explaining, answer: "x", verdict: "correct", feedback: "Yes." },
      { ...practise, isGivenUp: true, solution: "Add and halve." },
    ],
  });
  expect(screen.getByText(/The topic stays finished/)).toBeVisible();
  expect(screen.getByRole("link", { name: "Next topic" })).toBeVisible();
});

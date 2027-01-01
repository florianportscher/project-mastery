import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, makeDeveloper, test } from "./fixtures";

// Chromium's fake microphone beeps, which the mock AI takes for speech.
test.use({
  permissions: ["microphone"],
  launchOptions: {
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
    ],
  },
});

/** The mock AI takes a file for a lecture or an exam by its name. */
const pdf = (name: string) => ({
  name: `${name}.pdf`,
  mimeType: "application/pdf",
  buffer: readFileSync(
    path.join(
      __dirname,
      "../src/features/ingestion/workflows/test-files/exercise-sheet.pdf",
    ),
  ),
});

test("a Student prepares a Course, plans it with the tutor and confirms the plan", async ({
  page,
  course,
  student,
}) => {
  test.slow();
  // From the Course list, as after signing in.
  await page.goto("/courses");
  await page.getByRole("link", { name: course.name }).first().click();
  await page
    .locator("input[type=file]")
    .setInputFiles([pdf("Lecture 1"), pdf("Exam 2025")]);
  // The uploads belong to this page: leave once the Materials are there.
  const materials = page.getByRole("list", { name: "Materials" });
  await expect(materials).toContainText("Lecture 1");
  await expect(materials).toContainText("Exam 2025");
  // Once both are read it says when it starts by itself, and can be stopped.
  const notice = page.getByRole("region", { name: "Preparation" });
  await expect(notice).toContainText(/Preparation starts in \d+ seconds/, {
    timeout: 30_000,
  });
  await notice
    .getByRole("button", { name: "Wait, more files are coming" })
    .click();
  await expect(notice).toBeHidden();
  await page
    .getByRole("navigation", { name: "Course" })
    .getByRole("link", { name: "Study" })
    .click();
  await expect(page).toHaveURL(new RegExp(`/courses/${course.id}$`));

  // The topics appear by themselves, by lecture, and the exam is no lecture.
  const prepare = page.getByRole("button", { name: "Prepare", exact: true });
  await prepare.dblclick();
  const topics = page.getByRole("list", { name: "Topics" });
  await expect(topics.getByRole("heading")).toHaveText(["Lecture 1"], {
    timeout: 30_000,
  });
  // How often a topic is asked waits for what the Student calls relevant.
  await expect(topics).not.toContainText("the old exam");

  await page.getByRole("button", { name: "Start planning" }).click();
  const chat = page.getByRole("list", { name: "Conversation" });
  await expect(chat).toContainText("Mock reply to", { timeout: 30_000 });

  const plan = {
    new_in_exam: [],
    exam_date: "2027-03-01",
    hours_per_week: 6,
    goal: "Pass",
    background: "",
    wishes: "",
    briefly: ["t1"],
    leave_out: [],
    known: [],
    keep_for_end: ["P2"],
    not_relevant: [],
    exercise_groups: [],
  };
  const answer = page.getByRole("textbox", { name: "Your answer" });
  await answer.fill(`/mock plan ${JSON.stringify(plan)}`);
  await answer.press("Enter");

  const card = page.getByRole("region", { name: "Your plan" });
  await expect(card).toContainText("March 1, 2027", { timeout: 30_000 });
  await expect(card).toContainText("Exam 2025");
  await expect(topics).toContainText("briefly");
  await expect(topics).not.toContainText("the old exam");
  // The reply is on its way until the button works.
  await card.getByRole("button", { name: "Confirm this plan" }).click();
  const change = page.getByRole("button", { name: "Change the plan" });
  await expect(change).toBeVisible();
  await expect(topics).toContainText("In the old exam");
  await expect(
    page.getByText("1 question of your old exams is not covered"),
  ).toBeVisible();

  await page.reload();
  await expect(card).toContainText("6 hours a week");
  await expect(answer).toBeHidden();

  // Changing it goes on in the same conversation, also after a reload.
  await change.click();
  await expect(answer).toBeVisible();
  await page.reload();
  await expect(chat).toContainText("/mock plan");
  await expect(change).toBeHidden();

  // A developer follows a topic from the run back to the call that made it.
  await makeDeveloper(student);
  await page.goto(`/developer/runs/${course.id}`);
  await expect(
    page.getByRole("list", { name: "Steps" }).getByRole("listitem").first(),
  ).toContainText("What goes in");
  await page
    .getByRole("link", { name: "Compare topics and materials" })
    .click();
  // The page before has sections that open too.
  await expect(
    page.getByRole("heading", { name: `Topics of ${course.name}` }),
  ).toBeVisible();
  const material = page.locator("details").filter({ hasText: /^Lecture 1/ });
  await material.locator("summary").first().click();
  await material.getByRole("link", { name: /^t1 / }).first().click();
  await expect(
    page.getByRole("region", { name: "Its passages" }),
  ).toBeVisible();
  await page
    .getByRole("link", { name: "The call that divided this part" })
    .first()
    .click();
  await expect(
    page.getByRole("region", { name: "What this call is for" }),
  ).toBeVisible();

  // And takes the Course back to before its topics and makes them again.
  await page.goto("/developer");
  await page.getByRole("link", { name: "Clear data" }).click();
  const stored = page.getByRole("region", { name: course.name });
  const clearTopics = stored.getByRole("button", { name: "Clear: Topics" });
  await clearTopics.click();
  // While the tutor still replies it says so and stays open.
  const dialog = page.getByRole("alertdialog");
  await expect(async () => {
    await dialog.getByRole("button", { name: "Delete" }).click();
    await expect(dialog).toBeHidden({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  await expect(clearTopics).toBeDisabled();
  await expect(
    stored.getByRole("button", { name: "Clear: Whole preparation" }),
  ).toBeEnabled();
  await page.goto(`/courses/${course.id}`);
  await prepare.click();
  await expect(topics.getByRole("heading")).toHaveText(["Lecture 1"], {
    timeout: 30_000,
  });
  await expect(card).toBeHidden();
});

test("a Student tries a task, reads its chapter, explains it and solves a new task", async ({
  page,
  course,
  student,
}) => {
  test.slow();
  await page.goto(`/courses/${course.id}/materials`);
  await page.locator("input[type=file]").setInputFiles(pdf("Lecture 1"));
  await expect(page.getByRole("list", { name: "Materials" })).toContainText(
    "Lecture 1",
  );
  await page.goto(`/courses/${course.id}`);
  const now = page.getByRole("button", { name: "Start now" });
  await expect(now).toBeVisible({ timeout: 30_000 });
  await now.click();
  const start = page.getByRole("button", { name: "Start planning" });
  await expect(start).toBeVisible({ timeout: 30_000 });
  await start.click();
  const chat = page.getByRole("list", { name: "Conversation" });
  await expect(chat).toContainText("Mock reply to", { timeout: 30_000 });
  const plan = {
    new_in_exam: [],
    exam_date: "unknown",
    hours_per_week: 0,
    goal: "Pass",
    background: "",
    wishes: "",
    briefly: [],
    leave_out: [],
    known: [],
    keep_for_end: [],
    not_relevant: [],
    exercise_groups: [],
  };
  const message = page.getByRole("textbox", { name: "Your answer" });
  await message.fill(`/mock plan ${JSON.stringify(plan)}`);
  await message.press("Enter");
  await page
    .getByRole("button", { name: "Confirm this plan" })
    .click({ timeout: 30_000 });

  await page
    .getByRole("region", { name: "Next topic" })
    .getByRole("link", { name: "Start" })
    .click();
  await page.getByRole("button", { name: "Give me a task" }).dblclick();
  const task = page.getByRole("region", {
    name: "Task",
    exact: true,
  });
  await expect(task).toContainText("Mock task", { timeout: 30_000 });
  // A question while it is open goes to the tutor and is noted as help.
  const tutor = page.getByRole("complementary", { name: "Ask your tutor" });
  await expect(tutor).toContainText("counts as solved with help");
  const question = tutor.getByRole("textbox", { name: "Your question" });
  await question.fill("What is a sum?");
  await question.press("Enter");
  await expect(tutor).toContainText('Mock answer to "What is a sum?"', {
    timeout: 30_000,
  });
  await expect(tutor).not.toContainText("counts as solved with help");
  await task.getByRole("textbox", { name: "Your answer" }).fill("I think 5");
  await task.getByRole("button", { name: "Check my answer" }).dblclick();
  await expect(task).toContainText("the sum does not hold", {
    timeout: 30_000,
  });
  await expect(task).toContainText("Not solved");
  // The chapter is written meanwhile, also when the page is left.
  await page.reload();
  const chapter = page.getByRole("article", { name: "Chapter" });
  await expect(chapter).toContainText("Mock chapter", { timeout: 60_000 });

  await chapter.getByRole("button", { name: "Lecture 1 p. 1" }).first().click();
  await expect(page.getByRole("dialog")).toContainText("Page 1 of", {
    timeout: 15_000,
  });
  await page.keyboard.press("Escape");

  const marks = chapter.getByRole("button", { name: "Something is off here" });
  await marks.nth(1).click();
  await chapter.getByRole("textbox", { name: "Note" }).fill("Who is Ana?");
  await chapter.getByRole("button", { name: "Unclear" }).click();
  await expect(chapter).toContainText("written anew because it was unclear", {
    timeout: 30_000,
  });
  await expect(chapter).toContainText("You: Unclear. Who is Ana?");

  // Then they explain it, without the chapter, by speaking.
  await page.getByRole("button", { name: "I have read it" }).dblclick();
  const explain = page.getByRole("region", { name: "Explain it from memory" });
  const words = explain.getByRole("textbox", { name: "Your answer" });
  await expect(words).toBeVisible();
  await expect(chapter).toBeHidden();
  await expect(
    explain.getByRole("list", { name: "Questions to explain along" }),
  ).toContainText("Mock question: how does it go on?");
  await words.fill("One adds.");
  await explain.getByRole("button", { name: "That's my explanation" }).click();
  await expect(explain).toContainText("and when is it used?", {
    timeout: 30_000,
  });
  await words.fill("Well:");
  await explain.getByRole("button", { name: "Speak instead" }).click();
  const stop = explain.getByRole("button", { name: "Stop and write it down" });
  await expect(stop).toContainText("0:01");
  await expect(explain.getByRole("button", { name: "Answer" })).toBeDisabled();
  await stop.click();
  await expect(words).toHaveValue("Well: Mock speech: the sum is right.");
  await explain.getByRole("button", { name: "Answer" }).click();
  await expect(explain).toContainText("that is the core", { timeout: 30_000 });

  // A new task that they needed help with doesn't finish the topic.
  const fresh = page.getByRole("region", { name: "New task" });
  await expect(fresh).toContainText("Mock next task 1", { timeout: 30_000 });
  const answer = fresh.getByRole("textbox", { name: "Your answer" });
  const check = fresh.getByRole("button", { name: "Check my answer" });
  await answer.fill("7");
  await check.click();
  await expect(fresh).toContainText("Not solved", { timeout: 30_000 });
  await answer.fill("6 is right");
  await check.click();
  await expect(fresh).toContainText("Solved with help", { timeout: 30_000 });
  await page.getByRole("button", { name: "Give me another task" }).dblclick();
  await expect(fresh).toContainText("Mock next task 2", { timeout: 30_000 });
  await answer.fill("6 is right");
  await check.click();
  await expect(page.getByRole("region", { name: "Solved" })).toContainText(
    "this topic is finished",
    { timeout: 30_000 },
  );
  await page
    .getByRole("link", { name: /Next topic|Back to your plan/ })
    .click();
  await page.goto(`/courses/${course.id}`);
  const topics = page.getByRole("list", { name: "Topics" });
  await expect(topics).toContainText("solved");

  // The plan of the chapter was calculated with real Python, which only a
  // developer sees.
  await makeDeveloper(student);
  await page.goto("/developer");
  await page
    .getByRole("link", { name: /Learning a topic of/ })
    .first()
    .click();
  await page
    .getByRole("region", { name: "Plan the chapter" })
    .getByRole("link", { name: /2 calls.*python once/ })
    .click();
  // Both calls are one conversation, with the result where it was asked for.
  const result = page.getByText(/^Python says 4/);
  await expect(result).toBeHidden();
  await page.getByText("Its answer, which asks for python, is covered").click();
  await expect(result).toBeVisible();

  // Cleared, the topic can be learned again under the same plan.
  await page.goto("/developer/clear");
  await page
    .getByRole("region", { name: course.name })
    .getByRole("button", { name: "Clear: Learning" })
    .click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Delete" })
    .click();
  await expect(page.getByRole("alertdialog")).toBeHidden();
  await page.goto(`/courses/${course.id}`);
  await expect(page.getByRole("region", { name: "Next topic" })).toContainText(
    "Next: topic 1",
  );
});

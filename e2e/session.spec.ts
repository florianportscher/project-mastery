import { adminClient, expect, test } from "./fixtures";

/**
 * A whole session without the plan: quick questions one at a time, the
 * chapter, Go on to the tasks, "Task 1 of n", a reload that leads on to
 * the tasks, Next task, and the closing page.
 */
test("a Student goes through a session from the chapter to its end", async ({
  page,
  student,
  course,
}) => {
  const { error } = await adminClient().from("kcs").insert({
    owner: student.id,
    course_id: course.id,
    name: "Vectors",
    description: "Vectors add by components.",
    origin: "content",
    position: 0,
  });
  expect(error).toBeNull();

  await page.goto(`/courses/${course.id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await expect(
    page.getByRole("heading", { name: "Before the chapter" }),
  ).toBeVisible();
  // One question at a time.
  await expect(page.getByRole("group")).toHaveCount(1);
  for (;;) {
    await page.getByRole("radio").last().check();
    const next = page.getByRole("button", { name: "Next question" });
    if (!(await next.isVisible())) break;
    await next.click();
  }
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page).toHaveURL(/\/chapters\//);
  await expect(page.getByRole("status")).toHaveText("Checked", {
    timeout: 60_000,
  });
  await page.getByRole("button", { name: "Go on to the tasks" }).click();
  // The graph is offered once, with a way back to the session.
  await expect(
    page.getByRole("heading", { name: "Connect what you learned" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Open the graph" }).click();
  await page.getByRole("link", { name: "Back to the session" }).click();

  await expect(page).toHaveURL(/\/tasks\//, { timeout: 60_000 });
  await expect(
    page.getByRole("heading", { name: /^Task 1 of \d+$/ }),
  ).toBeVisible();
  // A reload and the session path both lead to the tasks, not the chapter.
  await page.goto(`/courses/${course.id}/session`);
  await expect(page).toHaveURL(/\/tasks\//);

  await page.getByRole("textbox", { name: "Your answer" }).fill("(4, 6)");
  await page.getByRole("button", { name: "Hand in" }).click();
  await expect(page.getByRole("region", { name: "Verdicts" })).toBeVisible();
  await page.reload();
  const main = page.getByRole("link", { name: /Next task|Finish the session/ });
  await main.click();

  // Work through the rest until the closing page: each round waits for the
  // next task or the closing heading, however long its preparation takes.
  const closing = page.getByRole("heading", { name: "This session is done" });
  const answer = page.getByRole("textbox", { name: "Your answer" });
  for (let round = 0; round < 6; round += 1) {
    await expect(closing.or(answer)).toBeVisible({ timeout: 60_000 });
    if (await closing.isVisible()) break;
    await answer.fill("(4, 6)");
    await page.getByRole("button", { name: "Hand in" }).click();
    await page
      .getByRole("link", { name: /Next task|Finish the session/ })
      .click();
  }
  await expect(closing).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("heading", { name: "Alone" })).toBeVisible();
});

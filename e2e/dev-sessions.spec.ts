import { adminClient, expect, test } from "./fixtures";

/** A finished session on the mock, read as a developer as a report. */
test("a developer sees a finished session's tasks, a result and a level change", async ({
  page,
  student,
  course,
}) => {
  const admin = adminClient();
  const kc = await admin.from("kcs").insert({
    owner: student.id,
    course_id: course.id,
    name: "Vectors",
    description: "Vectors add by components.",
    origin: "content",
    position: 0,
  });
  expect(kc.error).toBeNull();
  const dev = await admin.from("developers").insert({ user_id: student.id });
  expect(dev.error).toBeNull();

  await page.goto(`/courses/${course.id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await expect(
    page.getByRole("heading", { name: "Before the chapter" }),
  ).toBeVisible();
  for (;;) {
    await page.getByRole("radio").last().check();
    const next = page.getByRole("button", { name: "Next question" });
    if (!(await next.isVisible())) break;
    await next.click();
  }
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("status")).toHaveText("Checked", {
    timeout: 60_000,
  });
  await page.getByRole("button", { name: "Go on to the tasks" }).click();
  await page.getByRole("link", { name: "Open the graph" }).click();
  await page.getByRole("link", { name: "Back to the session" }).click();

  const closing = page.getByRole("heading", { name: "This session is done" });
  const answer = page.getByRole("textbox", { name: "Your answer" });
  for (let round = 0; round < 8; round += 1) {
    await expect(closing.or(answer)).toBeVisible({ timeout: 60_000 });
    if (await closing.isVisible()) break;
    await answer.fill("(4, 6)");
    await page.getByRole("button", { name: "Hand in" }).click();
    await page
      .getByRole("link", { name: /Next task|Finish the session/ })
      .click();
  }
  await expect(closing).toBeVisible({ timeout: 60_000 });

  await page.goto(`/courses/${course.id}`);
  await page.getByRole("link", { name: "Developer" }).click();
  await expect(page.getByRole("link", { name: "Map build" })).toBeVisible();
  await page.getByRole("link", { name: "Sessions" }).click();
  await expect(page.getByRole("cell", { name: "finished" })).toBeVisible();
  await page
    .getByRole("row", { name: /finished/ })
    .getByRole("link")
    .click();

  await expect(
    page.getByRole("heading", { name: "Before the chapter" }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Task 1" })).toBeVisible();
  const items = page.getByRole("listitem");
  await expect(
    items
      .filter({ hasText: "Handed in" })
      .filter({ hasText: "(4, 6)" })
      .first(),
  ).toBeVisible();
  // What a result counts for shows the level before → after.
  await expect(
    items.filter({ hasText: /What it counts for.*Vectors.* → / }).first(),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "The end" })).toBeVisible();

  // How this works on a phase opens the step's panel beside the report.
  await page
    .locator("section", {
      has: page.getByRole("heading", { name: "Before the chapter" }),
    })
    .getByRole("link", { name: "How this works" })
    .first()
    .click();
  const panel = page.getByRole("dialog");
  await expect(panel.getByText("Quick questions")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Before the chapter" }),
  ).toBeVisible();
  await panel.getByRole("button", { name: "Close" }).click();
  await expect(panel).toBeHidden();

  // The tab shows the session's path, a box's panel and the Harness view.
  await page.getByRole("link", { name: "How tutoring works" }).click();
  await page.getByRole("link", { name: /^Chapter/ }).click();
  await expect(panel.getByText("chapter", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Harness" }).click();
  await expect(page.getByText("brief-reply").first()).toBeVisible();
  // Every tutoring call says "None" under tools; the Brief's call lists some.
  const calls = page.getByRole("region", { name: "Calls" });
  await expect(calls.getByText("None", { exact: true }).first()).toBeVisible();
  const brief = calls.getByRole("listitem").filter({ hasText: "brief-reply" });
  await expect(brief.getByText("None", { exact: true })).toHaveCount(0);
  // A table says what it holds, who writes it and who reads it.
  await page.getByText("answers", { exact: true }).first().click();
  await expect(page.getByText("Written by").first()).toBeVisible();
  await expect(page.getByText("Read by").first()).toBeVisible();
});

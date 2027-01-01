import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "./fixtures";

/** The mock AI takes a file for a lecture by its name. */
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

test("a Student adds, replaces and deletes files later, and changes topics, and keeps what they did", async ({
  page,
  course,
}) => {
  test.slow();
  const files = page.locator("input[type=file]");
  const materials = page.getByRole("list", { name: "Materials" });
  const now = page.getByRole("button", { name: "Start now" });
  const update = page.getByText(/Your topics are updated in \d+ seconds/);
  const topics = page.getByRole("list", { name: "Topics" });
  const lectures = topics.getByRole("heading");
  await page.goto(`/courses/${course.id}/materials`);
  await files.setInputFiles(pdf("Lecture 1"));
  await expect(now).toBeVisible({ timeout: 30_000 });
  await now.click();
  await page.goto(`/courses/${course.id}`);
  await expect(lectures).toHaveText(["Lecture 1"], { timeout: 30_000 });

  // A plan, and the first topic is begun.
  await page.getByRole("button", { name: "Start planning" }).click();
  await expect(page.getByRole("list", { name: "Conversation" })).toContainText(
    "Mock reply to",
    { timeout: 30_000 },
  );
  const answer = page.getByRole("textbox", { name: "Your answer" });
  await answer.fill(
    `/mock plan ${JSON.stringify({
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
    })}`,
  );
  await answer.press("Enter");
  await page
    .getByRole("button", { name: "Confirm this plan" })
    .click({ timeout: 30_000 });
  await topics.getByRole("link").first().click();
  await page.getByRole("button", { name: "Give me a task" }).click();
  await expect(page.getByRole("region", { name: "Task" })).toContainText(
    "Mock task",
    { timeout: 30_000 },
  );

  // A new version of the lecture and another one, picked together.
  await page.goto(`/courses/${course.id}/materials`);
  await files.setInputFiles([pdf("Lecture 1"), pdf("Lecture 2")]);
  await page
    .getByRole("dialog", { name: "New version of this file?" })
    .getByRole("button", { name: "Replace the old one" })
    .click();
  await expect(materials.getByRole("listitem")).toHaveCount(2);
  await expect(materials).toContainText("New version.");
  await expect(update).toBeVisible({ timeout: 30_000 });
  await page.goto(`/courses/${course.id}`);
  await expect(
    page.getByText("Not in these topics yet: Lecture 1 (new version)"),
  ).toBeVisible();
  await expect(lectures).toHaveText(["Lecture 1"]);
  await now.click();
  await expect(lectures).toHaveText(["Lecture 1", "Lecture 2"], {
    timeout: 30_000,
  });
  await expect(topics.getByRole("link").first()).toHaveAttribute(
    "href",
    `/courses/${course.id}/topics/t1`,
  );
  await expect(topics).toContainText("begun");

  // What is wrong with one lecture is said in the Student's words.
  const pencil = topics.getByRole("button", {
    name: "Change the topics of Lecture 2",
  });
  await pencil.click();
  const dialog = page.getByRole("dialog", { name: "Change these topics" });
  await dialog.getByRole("textbox").fill("Join the two");
  await dialog.getByRole("button", { name: "Change them" }).click();
  await expect(dialog).toBeHidden();
  await expect(pencil).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Please try again")).toBeHidden();

  // The begun topic outlives its file.
  await page.goto(`/courses/${course.id}/materials`);
  await materials
    .getByRole("listitem")
    .filter({ hasText: "Lecture 1" })
    .getByRole("button", { name: "Material actions" })
    .click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Delete" })
    .click();
  await expect(materials.getByRole("listitem")).toHaveCount(1);
  await now.click();
  await page.goto(`/courses/${course.id}`);
  await expect(topics).toContainText("file deleted", { timeout: 30_000 });
  await expect(lectures).toHaveText(["Lecture 2", "Lecture 1"]);
  await topics.getByRole("link", { name: /of Lecture 1/ }).click();
  await expect(page.getByText(/What you did here stays/)).toBeVisible();
  await expect(page.getByRole("region", { name: "Task" })).toContainText(
    "Mock task",
  );
});

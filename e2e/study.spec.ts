import path from "node:path";
import { expect, makeDeveloper, test } from "./fixtures";

const PDF = path.join(
  __dirname,
  "../src/features/ingestion/workflows/test-files/exercise-sheet.pdf",
);

test("a Student prepares a Course, plans it with the tutor and confirms the plan", async ({
  page,
  course,
  student,
}) => {
  test.slow();
  // From the Course list, as after signing in.
  await page.goto("/courses");
  await page.getByRole("link", { name: course.name }).first().click();
  await page.locator("input[type=file]").setInputFiles(PDF);
  // The upload belongs to this page: leave once the Material is there.
  await expect(page.getByRole("list", { name: "Materials" })).toContainText(
    "exercise-sheet",
  );
  await page
    .getByRole("navigation", { name: "Course" })
    .getByRole("link", { name: "Study" })
    .click();
  await expect(page).toHaveURL(new RegExp(`/courses/${course.id}$`));

  // Appears by itself once the Material is read, and so do the topics.
  const prepare = page.getByRole("button", { name: "Prepare", exact: true });
  await expect(prepare).toBeVisible({ timeout: 30_000 });
  await prepare.dblclick();
  const topics = page.getByRole("list", { name: "Topics" });
  await expect(topics.getByRole("listitem")).toHaveCount(1, {
    timeout: 30_000,
  });

  await page.getByRole("button", { name: "Start planning" }).click();
  const chat = page.getByRole("list", { name: "Conversation" });
  await expect(chat).toContainText("Mock reply to", { timeout: 30_000 });

  const plan = {
    exam_date: "2027-03-01",
    hours_per_week: 6,
    goal: "Pass",
    background: "",
    wishes: "",
    briefly: ["t1"],
    leave_out: [],
    known: [],
    keep_for_end: ["D1"],
  };
  const answer = page.getByRole("textbox", { name: "Your answer" });
  await answer.fill(`/mock plan ${JSON.stringify(plan)}`);
  await answer.press("Enter");

  const card = page.getByRole("region", { name: "Your plan" });
  await expect(card).toContainText("March 1, 2027", { timeout: 30_000 });
  await expect(card).toContainText("exercise-sheet");
  await expect(topics).toContainText("briefly");
  // The reply is on its way until the button works.
  await card.getByRole("button", { name: "Confirm this plan" }).click();
  const change = page.getByRole("button", { name: "Change the plan" });
  await expect(change).toBeVisible();

  await page.reload();
  await expect(card).toContainText("6 hours a week");
  await expect(answer).toBeHidden();

  // Changing it goes on in the same conversation, also after a reload.
  await change.click();
  await expect(answer).toBeVisible();
  await page.reload();
  await expect(chat).toContainText("/mock plan");
  await expect(change).toBeHidden();

  // A developer takes the Course back to before its topics and makes them again.
  await makeDeveloper(student);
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
  await expect(topics.getByRole("listitem")).toHaveCount(1, {
    timeout: 30_000,
  });
  await expect(card).toBeHidden();
});

import { expect, test } from "./fixtures";

// Runs only in the mock-fault project, whose server fails every mock model
// call (playwright.config.ts).
test("with every AI call failing, the Brief shows the error state", async ({
  page,
  course,
}) => {
  await page.goto(course.briefPath);
  const input = page.getByRole("textbox", { name: "Message" });
  await input.fill("The exam is on 3 December.");
  await input.press("Enter");

  const log = page.getByRole("log");
  await expect(
    log.getByText("The AI could not reply. Please try again."),
  ).toBeVisible();
  await expect(log.getByRole("button", { name: "Try again" })).toBeVisible();
});

import path from "node:path";
import { expect, makeDeveloper, test } from "./fixtures";

const PDF = path.join(
  __dirname,
  "../src/features/ingestion/workflows/test-files/exercise-sheet.pdf",
);

test("a developer's own model, effort and prompt count from the next AI call on", async ({
  page,
  course,
  student,
}) => {
  await makeDeveloper(student);
  await page.goto("/developer");
  await page.getByRole("link", { name: "Models and prompts" }).click();

  const form = page.getByRole("region", { name: "Ingest" });
  await form.getByRole("combobox", { name: "Model" }).click();
  await page.getByRole("option", { name: /^meta\/muse-ember-1\.1/ }).click();
  await form.getByRole("combobox", { name: "Effort" }).click();
  await page.getByRole("option", { name: "low", exact: true }).click();
  await form.getByRole("textbox", { name: "Prompt" }).fill("My own prompt.");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form.getByRole("status")).toHaveText(
    "Saved. The next call uses it.",
  );

  // Still there after a reload, with the way back to the app's prompt.
  await page.reload();
  await expect(form.getByRole("combobox", { name: "Effort" })).toHaveText(
    "low",
  );
  await expect(form.getByRole("textbox", { name: "Prompt" })).toHaveValue(
    "My own prompt.",
  );
  await expect(
    form.getByRole("button", { name: "Put back the app's prompt" }),
  ).toBeVisible();

  await page.goto(course.path);
  await page.locator("input[type=file]").setInputFiles(PDF);
  await expect(page.getByRole("link", { name: "View chunks" })).toBeVisible({
    timeout: 30_000,
  });
  await page.getByRole("link", { name: "What happened" }).click();
  await page.getByText(/^Show all \d+$/).click();
  await page
    .getByRole("list", { name: "Timeline" })
    .getByRole("link", { name: /meta\/muse-ember-1\.1/ })
    .first()
    .click();

  await expect(page.getByLabel("Facts")).toContainText("Effortlow");
  const sent = page.getByRole("region", { name: "What was said" });
  await sent.getByText("Instructions", { exact: true }).click();
  await expect(sent.getByText("My own prompt.")).toBeVisible();
});

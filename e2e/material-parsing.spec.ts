import path from "node:path";
import { expect, makeDeveloper, test } from "./fixtures";

const PDF = path.join(
  __dirname,
  "..",
  "src",
  "features",
  "ingestion",
  "workflows",
  "test-files",
  "two-page-lecture.pdf",
);

test("a developer uploads a PDF and follows its parse to the chunks and the AI calls", async ({
  page,
  course,
  student,
}) => {
  await makeDeveloper(student);
  await page.goto(`/courses/${course.id}/materials`);
  // The "Upload files" button opens this hidden picker.
  await page.locator("input[type=file]").setInputFiles(PDF);

  const entry = page
    .getByRole("list", { name: "Materials" })
    .getByRole("listitem")
    .filter({ hasText: "two-page-lecture" });
  // The page refreshes itself while the parse runs (mock AI).
  await expect(entry.getByRole("link", { name: "View chunks" })).toBeVisible({
    timeout: 30_000,
  });

  await entry.getByRole("link", { name: "View chunks" }).click();

  await expect(
    page.getByRole("heading", { name: "two-page-lecture" }),
  ).toBeVisible();
  const chunks = page.getByRole("list", { name: "Chunks" });
  // The mock batch call reads both pages into one unit on page 1.
  const chunk = chunks.getByRole("article", { name: "Content, Page 1" });
  await expect(chunk).toBeVisible();
  // The mock formula $a^2 + b^2 = c^2$, rendered by KaTeX.
  await expect(chunk.locator(".katex")).toHaveCount(1);

  // The way a developer finds it: from the account menu.
  await page.goto("/courses");
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Developer view" }).click();
  await expect(
    page.getByRole("table", { name: "Cost by Course" }).getByText("Calculus"),
  ).toBeVisible();
  await page
    .getByRole("list", { name: "Runs" })
    .getByRole("link", { name: /Parse of two-page-lecture/ })
    .click();

  await expect(
    page.getByRole("list", { name: "Steps" }).getByRole("link").first(),
  ).toBeVisible();
  await page.getByText(/^Show all \d+$/).click();
  const timeline = page.getByRole("list", { name: "Timeline" });
  await expect(timeline.getByRole("listitem").first()).toContainText(
    "Parse started",
  );
  await expect(timeline.getByRole("listitem").last()).toContainText(
    "Parse finished",
  );
  await timeline
    .getByRole("link", { name: /Ingest/ })
    .first()
    .click();

  const sent = page.getByRole("region", { name: "What was said" });
  const instructions = sent.getByText("You transcribe consecutive pages");
  await expect(instructions).toBeHidden();
  await sent.getByText("Instructions", { exact: true }).click();
  await expect(instructions).toBeVisible();
  const material = sent.getByText("Material: two-page-lecture");
  await expect(material).toBeHidden();
  await sent.getByText(/^What it was sent/).click();
  await expect(material).toBeHidden();
  await sent.getByText("The course content it was sent is covered.").click();
  await expect(material).toBeVisible();

  // One switch uncovers everything, on the next page too.
  await page.getByRole("button", { name: "Uncover everything" }).click();
  await page.reload();
  await sent.getByText(/^What it was sent/).click();
  await expect(material).toBeVisible();
  await page.getByRole("button", { name: "Cover solutions again" }).click();
  await expect(material).toBeHidden();
});

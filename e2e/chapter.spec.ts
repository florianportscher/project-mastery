import { adminClient, expect, test } from "./fixtures";

/**
 * Start opens the quick questions, answering them starts a chapter that is
 * written and checked, a question changes it and Undo brings it back, and
 * the Summary holds the chapter.
 */
test("a Student starts a chapter, asks, undoes and finds it in the Summary", async ({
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
  await expect(page).toHaveURL(/\/session$/);
  await expect(
    page.getByRole("heading", { name: "Before the chapter" }),
  ).toBeVisible();
  for (const group of await page.getByRole("group").all())
    await group.getByRole("radio").last().check();
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page).toHaveURL(/\/chapters\//);
  await expect(page.getByRole("status")).toHaveText("Checked", {
    timeout: 60_000,
  });
  const chapter = page.getByRole("article", { name: "Chapter" });
  const written = await chapter.innerText();

  // Marking a passage offers to ask about it, and asking leaves the text where it is.
  const scrolled = () =>
    chapter.evaluate((el) => {
      const box = el.closest(".overflow-y-auto");
      if (!box) throw new Error("no scroll container around the chapter");
      return box.scrollTop;
    });
  await chapter.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el.querySelector("p, h1, h2, h3")!);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    el.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
  });
  const before = await scrolled();
  await page.getByRole("button", { name: "Ask about this" }).click();
  await expect(page.getByText("Marked:")).toBeVisible();
  await page.getByLabel("Your question").fill("Why?");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(page.getByRole("region", { name: "Reply" })).toBeVisible();
  expect(await scrolled()).toBe(before);
  // The mock fix replaced the first paragraph, which Undo brings back.
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(chapter).toContainText("Mock reply to");
  await expect(chapter).not.toHaveText(written);

  await page.getByRole("link", { name: "Summary" }).click();
  await expect(page.getByRole("heading", { name: "Summary" })).toBeVisible();
  await expect(page.getByText(written.split("\n")[0]!)).toBeVisible();
});

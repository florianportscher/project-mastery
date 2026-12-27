import type { Page } from "@playwright/test";
import { expect, seedMaterial, test } from "./fixtures";
import path from "node:path";

/** Every page fits a phone: nothing scrolls sideways at 390 px. */
test.use({ viewport: { width: 390, height: 844 } });

/** Whether the page or one of its scroll areas is wider than the window. */
const scrollsSideways = (page: Page) =>
  page.evaluate(
    () =>
      [document.documentElement, ...document.querySelectorAll("*")].some(
        (el) =>
          el.scrollWidth > el.clientWidth + 1 &&
          ["auto", "scroll"].includes(getComputedStyle(el).overflowX),
      ) || document.documentElement.scrollWidth > window.innerWidth + 1,
  );

test("the pages fit a phone, with and without Materials", async ({
  page,
  student,
  course,
}) => {
  const check = async (target: string) => {
    await page.goto(target);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await scrollsSideways(page), target).toBe(false);
  };
  await check(course.path);
  const { id } = await seedMaterial(student.id, course.id, {
    name: "A lecture with a rather long name, as real uploads have them",
    file: path.join(__dirname, "files", "lecture-notes.pdf"),
    mediaType: "application/pdf",
  });
  for (const target of ["/courses", course.path, `${course.path}/${id}`])
    await check(target);
});

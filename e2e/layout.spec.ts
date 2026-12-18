import type { Page } from "@playwright/test";
import { adminClient, expect, seedKc, test } from "./fixtures";

/**
 * Every page fits a phone: nothing scrolls sideways at 390 px. Each page
 * adds itself here once it uses the page frame.
 */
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

test("the pages fit a phone", async ({ page, student, course }) => {
  await seedKc(student.id, course.id);
  const pages = [
    `/courses/${course.id}`,
    `/courses/${course.id}/summary`,
    `/courses/${course.id}/graph`,
    `/courses/${course.id}/map`,
    `/courses/${course.id}/mock-exam`,
    `/courses/${course.id}/materials`,
    `/courses/${course.id}/brief`,
    "/courses",
  ];
  for (const path of pages) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await scrollsSideways(page), path).toBe(false);
  }
});

test("a session's pages fit a phone", async ({ page, student, course }) => {
  test.setTimeout(90_000);
  await seedKc(student.id, course.id);
  await page.goto(`/courses/${course.id}`);
  await page.getByRole("button", { name: "Start" }).click();
  await expect(
    page.getByRole("heading", { name: "Before the chapter" }),
  ).toBeVisible();
  expect(await scrollsSideways(page), "quick questions").toBe(false);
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
  expect(await scrollsSideways(page), "chapter").toBe(false);
  await page.getByRole("button", { name: "Go on to the tasks" }).click();
  await expect(page).toHaveURL(/\/tasks\//, { timeout: 60_000 });
  expect(await scrollsSideways(page), "task").toBe(false);
});

test("the graph fills half a phone's screen", async ({
  page,
  student,
  course,
}) => {
  const admin = adminClient();
  const owned = { owner: student.id, course_id: course.id };
  const kc = crypto.randomUUID();
  const chapter = crypto.randomUUID();
  const rows = [
    admin.from("kcs").insert({
      ...owned,
      id: kc,
      name: "Vectors",
      description: "Vectors are basic.",
      origin: "content",
      position: 0,
    }),
    admin
      .from("chapters")
      .insert({ ...owned, id: chapter, text: "A chapter.", status: "checked" }),
  ];
  for (const insert of rows) expect((await insert).error).toBeNull();
  expect(
    (
      await admin
        .from("chapter_kcs")
        .insert({ ...owned, chapter_id: chapter, kc_id: kc, position: 0 })
    ).error,
  ).toBeNull();

  await page.goto(`/courses/${course.id}/graph`);
  const canvas = page.getByLabel("Graph", { exact: true });
  await expect(canvas).toBeVisible();
  const box = await canvas.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(844 / 2);
  expect(await scrollsSideways(page), "graph").toBe(false);
});

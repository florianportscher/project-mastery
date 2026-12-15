import { adminClient, expect, test } from "./fixtures";

/**
 * Two ideas of a written chapter lie beside the graph. The Student puts
 * them in, draws an arrow with its text and compares on the mock. After a
 * reload everything is where it was left, and a narrow screen shows the
 * graph without the editor.
 */
test("a Student builds a small graph, compares it and finds it after a reload", async ({
  page,
  student,
  course,
}) => {
  const admin = adminClient();
  const owned = { owner: student.id, course_id: course.id };
  const chapter = crypto.randomUUID();
  const kcs = ["Vectors", "Matrices"].map((name, position) => ({
    ...owned,
    id: crypto.randomUUID(),
    name,
    description: `${name} are basic.`,
    origin: "content",
    position,
  }));
  expect((await admin.from("kcs").insert(kcs)).error).toBeNull();
  expect(
    (
      await admin.from("chapters").insert({
        ...owned,
        id: chapter,
        text: "A chapter.",
        status: "checked",
      })
    ).error,
  ).toBeNull();
  expect(
    (
      await admin.from("chapter_kcs").insert(
        kcs.map((kc, position) => ({
          ...owned,
          chapter_id: chapter,
          kc_id: kc.id,
          position,
        })),
      )
    ).error,
  ).toBeNull();

  await page.goto(`/courses/${course.id}/graph`);
  const compare = page.getByRole("button", { name: "Compare" });
  await expect(compare).toBeDisabled();

  await page.getByRole("button", { name: "Add Vectors to the graph" }).click();
  await page.getByRole("button", { name: "Add Matrices to the graph" }).click();
  await page.getByLabel("Draw an arrow to").click();
  await page.getByRole("option", { name: "Vectors" }).click();
  await page.getByLabel("What does this arrow mean?").fill("builds on");
  await expect(compare).toBeEnabled();
  await compare.click();
  await expect(compare).toBeDisabled();
  await expect(page.getByRole("status")).toHaveText("Saved");

  await page.reload();
  const graph = page.getByLabel("Graph", { exact: true });
  await expect(graph.getByText("Vectors")).toBeVisible();
  await expect(graph.getByText("builds on")).toBeVisible();
  await expect(
    page.getByText("Every idea of your chapters is in the graph."),
  ).toBeVisible();

  await page.setViewportSize({ width: 390, height: 800 });
  await expect(page.getByText("can only be viewed")).toBeVisible();
  const canvas = await page.getByLabel("Graph", { exact: true }).boundingBox();
  expect(canvas!.height).toBeGreaterThanOrEqual(400);
  await expect(page.getByRole("button", { name: "Compare" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "New ideas" })).toHaveCount(0);
});

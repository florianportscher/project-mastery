import { adminClient, expect, test } from "./fixtures";

const PIXEL =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

async function seedTask(studentId: string, courseId: string) {
  const admin = adminClient();
  const owned = { owner: studentId, course_id: courseId };
  const kc = crypto.randomUUID();
  const task = crypto.randomUUID();
  const check = ({ error }: { error: { message: string } | null }) =>
    expect(error).toBeNull();
  check(
    await admin.from("kcs").insert({
      ...owned,
      id: kc,
      name: "Vectors",
      description: "Vectors add by components.",
      origin: "content",
      position: 0,
    }),
  );
  check(
    await admin.from("tasks").insert({
      ...owned,
      id: task,
      kind: "new",
      statement: "Add the vectors (1, 2) and (3, 4).",
      steps: [{ kcId: kc, shows: "Adds component by component: (4, 6)." }],
      solution: "(1+3, 2+4) = (4, 6)",
      final_answers: [],
    }),
  );
  check(
    await admin.from("task_kcs").insert({ ...owned, task_id: task, kc_id: kc }),
  );
  return task;
}

/**
 * A hint, a typed answer with feedback, the verdict on the plan as With
 * help, and "That's not right" taking it out of the count again.
 */
test("a Student solves a task with a hint and disputes the verdict", async ({
  page,
  student,
  course,
}) => {
  const task = await seedTask(student.id, course.id);
  await page.goto(`/courses/${course.id}/tasks/${task}`);
  await expect(page.getByText("Written by the AI")).toBeVisible();

  await page.getByRole("button", { name: "Give me a hint" }).click();
  await expect(page.getByRole("region", { name: "Help" })).toBeVisible();

  await page.getByLabel("Your answer").fill("(4, 6)");
  await page.getByRole("button", { name: "Hand in" }).click();
  await expect(page.getByRole("region", { name: "Feedback" })).toContainText(
    "Step 1: A slip, counts as right",
  );
  await expect(page.getByRole("region", { name: "Verdicts" })).toContainText(
    "Vectors: With help",
  );

  await page.goto(`/courses/${course.id}`);
  await expect(page.getByText("With help")).toBeVisible();

  await page.goto(`/courses/${course.id}/tasks/${task}`);
  await page.getByRole("button", { name: "That's not right" }).click();
  await expect(page.getByText("Taken out of the count")).toBeVisible();
  await page.goto(`/courses/${course.id}`);
  await expect(page.getByText("With help")).toHaveCount(0);
});

/** The solution is always there, and a photo reaches the feedback call. */
test("a Student sends a photo and opens the solution", async ({
  page,
  student,
  course,
}) => {
  const task = await seedTask(student.id, course.id);
  await page.goto(`/courses/${course.id}/tasks/${task}`);

  await page.getByLabel("Add a photo").setInputFiles({
    name: "work.png",
    mimeType: "image/png",
    buffer: Buffer.from(PIXEL, "base64"),
  });
  await expect(page.getByRole("img", { name: "Your photo" })).toBeVisible();
  await page.getByRole("button", { name: "Hand in" }).click();
  // The mock cannot read photos, which shows the photo got as far as the call.
  await expect(page.getByText("The photo could not be read")).toBeVisible();

  await page.getByRole("button", { name: "Show the solution" }).click();
  await expect(page.getByRole("region", { name: "Solution" })).toContainText(
    "(4, 6)",
  );
});

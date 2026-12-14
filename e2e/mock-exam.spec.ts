import { adminClient, expect, test } from "./fixtures";

const PIXEL =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

/**
 * An old exam is prepared (stored as the workflow leaves it), started and
 * answered by typing and by photo. After a reload both answers are there,
 * the handed-in exam shows its result on the mock, and it counts.
 */
test("a Student sits a Mock exam, reloads it and reads the result", async ({
  page,
  student,
  course,
}) => {
  const admin = adminClient();
  const owned = { owner: student.id, course_id: course.id };
  const check = ({ error }: { error: { message: string } | null }) =>
    expect(error).toBeNull();
  const kc = crypto.randomUUID();
  const exam = crypto.randomUUID();
  const run = crypto.randomUUID();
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
    await admin.from("exams").insert({
      ...owned,
      id: exam,
      name: "Exam 2024",
      position: 0,
      confirmed: true,
      reserved: true,
    }),
  );
  check(
    await admin.from("exam_runs").insert({
      ...owned,
      id: run,
      exam_id: exam,
      minutes: 10,
      prepared_at: new Date().toISOString(),
    }),
  );
  const statements = [
    "Add the vectors (1, 2) and (3, 4).",
    "Add the vectors (0, 1) and (5, 5).",
  ];
  for (const [i, statement] of statements.entries()) {
    const task = crypto.randomUUID();
    check(
      await admin.from("tasks").insert({
        ...owned,
        id: task,
        kind: "exercise",
        statement,
        steps: [{ kcId: kc, shows: "Adds component by component." }],
        solution: "Add each component.",
        final_answers: [],
        exam_run_id: run,
        created_at: new Date(Date.now() + i * 1000).toISOString(),
      }),
    );
    check(
      await admin
        .from("task_kcs")
        .insert({ ...owned, task_id: task, kc_id: kc }),
    );
  }

  await page.goto(`/courses/${course.id}/mock-exam`);
  await expect(page.getByText("Kept unseen")).toBeVisible();
  await page.getByRole("link", { name: "Open it" }).click();
  await page.getByRole("button", { name: "Start" }).click();

  await expect(page.getByRole("timer")).toBeVisible();
  await page.getByLabel("Answer to task 1").fill("(4, 6)");
  await page
    .getByLabel("Add a photo")
    .first()
    .setInputFiles({
      name: "work.png",
      mimeType: "image/png",
      buffer: Buffer.from(PIXEL, "base64"),
    });
  await expect(page.getByRole("img", { name: "Your photo" })).toBeVisible();
  await expect(page.getByRole("status").first()).toHaveText("Saved");

  await page.reload();
  await expect(page.getByLabel("Answer to task 1")).toHaveValue("(4, 6)");
  await expect(page.getByRole("img", { name: "Your photo" })).toBeVisible();

  await expect(page.getByText("Add each component.")).toHaveCount(0);
  await page.getByRole("button", { name: "Hand in" }).click();
  await page.getByRole("button", { name: "Yes, hand in" }).click();
  await expect(page.getByRole("heading", { name: "Result" })).toBeVisible({
    timeout: 60_000,
  });
  await expect(
    page.getByRole("heading", { name: /^Task 1:/ }),
  ).not.toContainText("Not reached");
  await expect(
    page.getByText(/^\d of 2 tasks right · \d+ min used/),
  ).toBeVisible();
  await page.getByRole("heading", { name: /^Task 1:/ }).click();
  await expect(page.getByRole("region", { name: "Solution" })).toContainText(
    "Add each component.",
  );
  await expect(page.getByRole("heading", { name: /^Task 2:/ })).toContainText(
    "Not reached",
  );

  await page.goto(`/courses/${course.id}/mock-exam`);
  await expect(page.getByText("you sat it once")).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Earlier results" }),
  ).toContainText("Exam 2024");
});

import path from "node:path";
import { adminClient, expect, seedMaterial, test } from "./fixtures";

/**
 * A Course opens on its Plan: what old exams test comes first, a KC they
 * need is raised with it, and what no old exam tests comes last.
 */
test("a Course opens on its plan in order, with the reasons", async ({
  page,
  student,
  course,
}) => {
  const admin = adminClient();
  const owned = { owner: student.id, course_id: course.id };
  const check = ({ error }: { error: { message: string } | null }) => {
    expect(error).toBeNull();
  };
  const material = await seedMaterial(student.id, course.id, {
    name: "Exam 2024",
    file: path.join(__dirname, "files", "lecture-notes.pdf"),
    mediaType: "application/pdf",
  });
  const [vectors, matrices, limits] = [
    crypto.randomUUID(),
    crypto.randomUUID(),
    crypto.randomUUID(),
  ];
  check(
    await admin.from("kcs").insert(
      [
        [vectors, "Vectors"],
        [matrices, "Matrices"],
        [limits, "Limits"],
      ].map(([id, name], position) => ({
        ...owned,
        id,
        name,
        description: `${name}.`,
        origin: "content" as const,
        position,
      })),
    ),
  );
  check(
    await admin
      .from("prerequisite_links")
      .insert({ ...owned, from_kc: vectors, to_kc: matrices }),
  );
  const exam = crypto.randomUUID();
  check(
    await admin.from("exams").insert({
      ...owned,
      id: exam,
      name: "Exam 2024",
      position: 0,
      confirmed: true,
    }),
  );
  for (const position of [0, 1]) {
    const chunk = await admin
      .from("chunks")
      .insert({
        ...owned,
        material_id: material.id,
        position,
        page_from: 1,
        page_to: 1,
        label: "exercise",
        markdown: `Task ${position + 1}`,
      })
      .select("id")
      .single();
    check(chunk);
    const exercise = await admin
      .from("exercises")
      .insert({
        ...owned,
        exam_id: exam,
        difficulty: 2,
        position,
        question_chunk_id: chunk.data!.id,
      })
      .select("id")
      .single();
    check(exercise);
    check(
      await admin
        .from("exercise_kcs")
        .insert({ ...owned, exercise_id: exercise.data!.id, kc_id: matrices }),
    );
  }

  await page.goto(`/courses/${course.id}`);

  await expect(page).toHaveURL(new RegExp(`/courses/${course.id}$`));
  await expect(page.getByText("0 of 3 learned")).toBeVisible();
  const rows = page.locator("section ol > li");
  await expect(rows).toHaveText([
    /Vectors\s*New\s*Needed for Matrices/,
    /Matrices\s*New\s*In 2 old exam tasks/,
    /Limits\s*New\s*In no old exam/,
  ]);
  await expect(
    page.getByText(/Your goal, about 70% of the exam/),
  ).toBeVisible();
  await expect(page.getByRole("region", { name: "Next" })).toContainText(
    "Vectors",
  );
  await expect(
    page.getByRole("heading", { name: "Learn first" }),
  ).toBeVisible();
  await expect(
    page.getByText("Asked in two or more old exam tasks", { exact: false }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Last" })).toBeVisible();
});

import type { CourseMap } from "@/features/tutoring/domain/course-map";
import { adminClient, expect, seedMaterial, test } from "./fixtures";
import { slidesPdf } from "./slides-pdf";

const PAGES = 90;
const CITED = [60, PAGES];

/** Stores a topic whose chapter cites the pages `CITED` of the Material. */
async function seedChapter(owner: string, course: string, material: string) {
  const place = { document: "D1", from: 1, to: 1, pageFrom: 1, pageTo: PAGES };
  const map: CourseMap = {
    documents: [{ id: "D1", materialId: material, name: "Lecture 1" }],
    parts: [
      {
        id: "P1",
        title: "Lecture 1",
        kind: "teaching",
        place,
        printed: "",
        plan: "",
        gone: false,
        aside: [],
        copies: [],
        repeats: null,
        calls: {},
      },
    ],
    topics: [
      {
        id: "t1",
        part: "P1",
        title: "Adding",
        question: "What is a sum?",
        terms: [],
        places: [place],
        needs: [],
      },
    ],
    questions: [],
    announced: [],
    calls: {},
  };
  const chapter = `# Adding\n\n${CITED.map((page) => `A sum. [[Lecture 1 p. ${page}]]`).join("\n\n")}`;
  const admin = adminClient();
  const files = await admin.from("course_files").insert(
    Object.entries({
      "map.json": JSON.stringify(map),
      "chapters/t1.md": chapter,
    }).map(([name, content]) => ({ course_id: course, owner, name, content })),
  );
  expect(files.error).toBeNull();
  const session = await admin.from("sessions").insert({
    course_id: course,
    owner,
    kind: "topic",
    topic: "t1",
    step: "chapter",
    working: false,
  });
  expect(session.error).toBeNull();
}

// jsdom has no layout, so only a browser can tell which page is in view.
test("a page link in a chapter shows that page of a long file", async ({
  page,
  course,
  student,
}) => {
  const { id } = await seedMaterial(student.id, course.id, {
    name: "Lecture 1",
    file: slidesPdf(PAGES),
    mediaType: "application/pdf",
  });
  await seedChapter(student.id, course.id, id);

  await page.goto(`/courses/${course.id}/topics/t1`);
  const dialog = page.getByRole("dialog");
  const slide = (number: number) =>
    dialog.getByText(`Slide ${number}`, { exact: true });
  for (const viewport of [
    { width: 1280, height: 720 },
    { width: 390, height: 844 },
    { width: 844, height: 390 },
  ]) {
    await page.setViewportSize(viewport);
    for (const number of CITED) {
      await page
        .getByRole("button", { name: `Lecture 1 p. ${number}` })
        .click();
      await expect(slide(number)).toBeInViewport({ timeout: 15_000 });
      await expect(dialog).toContainText(`Page ${number} of ${PAGES}`);
      // Drawing all pages at once takes seconds in a real file.
      expect(await dialog.locator("canvas").count()).toBeLessThan(30);

      await dialog.getByRole("button", { name: "Previous page" }).click();
      await expect(slide(number - 1)).toBeInViewport();
      await expect(dialog).toContainText(`Page ${number - 1} of ${PAGES}`);
      await page.keyboard.press("Escape");
    }
  }
});

import { adminClient, expect, openBriefData, test } from "./fixtures";

// The mock AI (AI_PROVIDER=mock) quotes the message and ends with this.
const REPLY_END = "it never calls a real model.";
// It streams a word every 75 ms, so a reply takes several seconds under load.
const REPLY_DONE = { timeout: 15_000 };

test.describe("signed in", () => {
  test("opens the Brief with its opening question and keeps the conversation", async ({
    page,
    course,
  }) => {
    await page.goto(`/courses/${course.id}/materials`);
    // The Brief tab carries a dot until the Brief is done.
    await page.getByRole("link", { name: /^Brief/ }).click();
    await expect(page).toHaveURL(`/courses/${course.id}/brief`);

    const log = page.getByRole("log");
    await expect(log.getByText("When is it?")).toBeVisible();

    const input = page.getByRole("textbox", { name: "Message" });
    await input.fill("The exam is on 3 December.");
    await input.press("Enter");
    await expect(log.getByText(REPLY_END)).toBeVisible(REPLY_DONE);

    // The reply is stored just as its stream ends.
    await expect
      .poll(async () => {
        const { data } = await adminClient()
          .from("brief_messages")
          .select("id")
          .eq("course_id", course.id)
          .eq("role", "assistant");
        return data?.length;
      })
      .toBe(2);

    await page.reload();
    await expect(log.getByText("When is it?")).toBeVisible();
    await expect(
      log.getByText("The exam is on 3 December.", { exact: true }),
    ).toBeVisible();
    await expect(log.getByText(REPLY_END)).toBeVisible(REPLY_DONE);
  });

  test("asks whether an exam the build found is an old exam, and the panel answers it", async ({
    page,
    student,
    course,
  }) => {
    const admin = adminClient();
    // The exam as the map build stores it.
    const exam = await admin.from("exams").insert({
      course_id: course.id,
      owner: student.id,
      name: "Klausur 2024",
      position: 0,
    });
    expect(exam.error).toBeNull();
    const brief = await admin.from("briefs").insert({
      course_id: course.id,
      owner: student.id,
      exam_date: "2026-12-03",
      goal: "pass",
      open_book: false,
      formula_sheet: false,
      calculator: true,
      scope_confirmed: true,
    });
    expect(brief.error).toBeNull();

    await page.goto(`/courses/${course.id}/brief`);
    const log = page.getByRole("log");
    await expect(
      log.getByText("This looks like an old exam. Is it one?"),
    ).toBeVisible();
    await expect(log.getByText("Klausur 2024", { exact: true })).toBeVisible();

    // Asked once: a reload shows the same single question.
    await page.reload();
    await expect(log.getByText(/looks like an old exam/)).toHaveCount(1);

    const panel = await openBriefData(page);
    const examSection = panel.getByRole("region", { name: "Old exams" });
    await expect(examSection).toBeVisible();

    // The Plan and the Mock exam page ask about the exam until it is answered.
    const notice = "1 exam found. Is it an old exam?";
    await page.goto(`/courses/${course.id}`);
    await expect(page.getByText(notice)).toBeVisible();
    await page.goto(`/courses/${course.id}/mock-exam`);
    await expect(page.getByText(notice)).toBeVisible();

    // Switch it on without the AI: both pages follow.
    await page.goto(`/courses/${course.id}/brief`);
    const section = (await openBriefData(page)).getByRole("region", {
      name: "Old exams",
    });
    const keep = section.getByRole("switch", {
      name: "Keep for the Mock exam",
    });
    await expect(keep).toBeDisabled();
    await section.getByRole("switch", { name: "Old exam" }).check();
    await expect(keep).toBeEnabled();
    await keep.check();
    await expect(keep).toBeChecked();
    await page.goto(`/courses/${course.id}/mock-exam`);
    await expect(page.getByText(notice)).toHaveCount(0);
    await expect(page.getByText("Klausur 2024")).toBeVisible();
  });
});

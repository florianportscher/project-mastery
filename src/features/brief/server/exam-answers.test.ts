// @vitest-environment node
// The panel's switches: the same rules as the AI's saveBrief.
import { describe, expect, test, vi } from "vitest";
import type { Supabase } from "@/lib/supabase/types";
import {
  COURSE,
  EXAM_2024,
  KLAUSUR_2023,
  STUDENT,
  db,
} from "./handler-testing";

vi.mock("server-only", () => ({}));

const { setExamAnswer, countUnansweredExams } = await import("./exam-answers");
const supabase = () => db as unknown as Supabase;
const found = (id: string) => db.tables.exams.find((e) => e.id === id)!;

async function set(
  examId: string,
  change: { old?: boolean; reserved?: boolean },
) {
  if (db.tables.briefs.length === 0)
    db.tables.briefs.push({ course_id: COURSE, owner: STUDENT });
  return setExamAnswer(supabase(), COURSE, examId, change);
}

describe("setExamAnswer", () => {
  test("Old exam on answers the exam, and Keep for the Mock exam needs it", async () => {
    expect(await set(EXAM_2024, { reserved: true })).toMatch(
      /Only an old exam/,
    );
    expect(found(EXAM_2024).reserved).toBe(false);

    expect(await set(EXAM_2024, { old: true })).toBeNull();
    expect(found(EXAM_2024)).toMatchObject({ confirmed: true, asked: true });
    expect(found(KLAUSUR_2023).confirmed).toBeNull();

    expect(await set(EXAM_2024, { reserved: true })).toBeNull();
    expect(found(EXAM_2024).reserved).toBe(true);
    expect(db.tables.briefs[0]?.reserved_exam_answered).toBe(true);
  });

  test("Old exam off releases it, unless a Mock exam sat it", async () => {
    await set(EXAM_2024, { old: true });
    await set(EXAM_2024, { reserved: true });
    await set(EXAM_2024, { old: false });
    expect(found(EXAM_2024)).toMatchObject({
      confirmed: false,
      reserved: false,
    });

    await set(KLAUSUR_2023, { old: true });
    db.tables.mock_exams.push({
      id: "run",
      owner: STUDENT,
      course_id: COURSE,
      status: "submitted",
      reserved_exam_id: KLAUSUR_2023,
    });
    expect(await set(KLAUSUR_2023, { old: false })).toMatch(/already used/);
    expect(found(KLAUSUR_2023).confirmed).toBe(true);
  });

  test("counts the exams still unanswered", async () => {
    expect(await countUnansweredExams(supabase(), COURSE)).toBe(2);
    await set(EXAM_2024, { old: false });
    expect(await countUnansweredExams(supabase(), COURSE)).toBe(1);
  });
});

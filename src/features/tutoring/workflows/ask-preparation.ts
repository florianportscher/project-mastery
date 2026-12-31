import "server-only";
import {
  cutTopicsCallSettings,
  findPartsCallSettings,
  gradeExercisesCallSettings,
  groupExercisesCallSettings,
  joinPartsCallSettings,
  listTasksCallSettings,
  matchSolutionsCallSettings,
  placeQuestionsCallSettings,
} from "@/features/tutoring/ai/preparation";
import { UnusableAnswer } from "@/features/tutoring/domain/file-parts";
import type { PreparationTask } from "@/features/tutoring/domain/preparation-calls";
import {
  answerFile,
  readAnswer,
  writeAnswer,
} from "@/features/tutoring/server/course-files";
import { recordEvent } from "@/features/tracking/server";
import { meteredStream, withOwnSettings } from "@/features/usage/server";
import type { AdminSupabase } from "@/lib/supabase/types";

/** The model calls of `prepare-steps.ts`, with the answers kept so far. */

/** What a model call came to. */
export type Answer<T> =
  | { kind: "value"; value: T }
  /** The call failed or its answer has the wrong form. */
  | { kind: "useless" }
  | { kind: "limit"; reason: string }
  | { kind: "gone" };

export type Course = { id: string; owner: string };

export const eventOf = ({ id, owner }: Course) => ({
  studentId: owner,
  courseId: id,
  run: { kind: "prepare" as const, id },
});

const CALLS = {
  find_parts: { settings: findPartsCallSettings, about: "material" },
  cut_topics: { settings: cutTopicsCallSettings, about: "material" },
  list_tasks: { settings: listTasksCallSettings, about: "material" },
  join_parts: { settings: joinPartsCallSettings, about: "course" },
  place_questions: { settings: placeQuestionsCallSettings, about: "course" },
  group_exercises: { settings: groupExercisesCallSettings, about: "course" },
  grade_exercises: { settings: gradeExercisesCallSettings, about: "course" },
  match_solutions: { settings: matchSolutionsCallSettings, about: "course" },
} as const satisfies Record<PreparationTask, object>;

class CallFailed extends Error {}

/** One call about each portion of a long text, at the same time. */
export async function askAll<Portion, T>(
  portions: Portion[],
  askOne: (portion: Portion) => Promise<Answer<T>>,
): Promise<Answer<T[]>> {
  const values: T[] = [];
  for (const answer of await Promise.all(portions.map(askOne))) {
    if (answer.kind !== "value") return answer;
    values.push(answer.value);
  }
  return { kind: "value", value: values };
}

/**
 * One call of the preparation with one user message, read by `read`, which
 * also gets the call's id. A good answer is stored under exactly what was
 * sent. So the work on a Material before the preparation counts for it, and
 * an attempt after a failure makes only the calls that are missing. A call
 * that sends something else, such as with a developer's changed settings, is
 * made.
 */
export async function ask<T>(
  admin: AdminSupabase,
  course: Course,
  task: PreparationTask,
  prompt: string,
  read: (output: unknown, call: string, isStored: boolean) => T,
): Promise<Answer<T>> {
  const { settings, about } = CALLS[task];
  const call = await withOwnSettings(admin, course.owner, task, {
    ...settings(),
    prompt,
  } as Parameters<typeof meteredStream>[2]);
  const file = answerFile(
    about,
    task,
    call.model,
    String(call.reasoning),
    String(call.instructions),
    prompt,
  );
  const earlier = await readAnswer(admin, course, file);
  if (earlier !== undefined) {
    try {
      const value = read(earlier.output, earlier.call, true);
      await recordEvent(admin, {
        ...eventOf(course),
        type: "answer_reused",
        data: { task, call: earlier.call },
      });
      return { kind: "value", value };
    } catch (error) {
      // Stored by a version of the app that asked for another form.
      if (!isUnusable(error)) throw error;
    }
  }
  try {
    const result = await meteredStream(
      admin,
      {
        studentId: course.owner,
        task,
        courseId: course.id,
        run: { kind: "prepare", id: course.id },
        callFailed: (error) => {
          throw new CallFailed(String(error), { cause: error });
        },
      },
      call,
    );
    if (!result.ok) return { kind: "limit", reason: result.reason };
    const output = await result.output.catch((error: unknown) => {
      throw new CallFailed(String(error), { cause: error });
    });
    const value = read(output, result.callId, false);
    await writeAnswer(admin, course, file, { call: result.callId, output });
    return { kind: "value", value };
  } catch (error) {
    if (!(error instanceof CallFailed) && !isUnusable(error)) throw error;
    console.error(`The ${task} call gave nothing usable:`, error);
    return { kind: "useless" };
  }
}

/** An answer of the wrong form (Zod's error), or one that code refused. */
const isUnusable = (error: unknown) =>
  error instanceof UnusableAnswer ||
  (error instanceof Error && error.name === "ZodError");

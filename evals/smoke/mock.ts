import {
  gradeExamRun,
  handInMockExam,
  judgementOf,
  loadExamRun,
  prepareExamRun,
  saveExamAnswer,
} from "@/features/tasks/server";
import { signInAsUser } from "@/lib/supabase/admin";
import { GOLD_SLUG } from "./gold-course";
import { readSnapshot, seedSnapshot } from "./gold-seed";
import { result, type SmokeCheck } from "./smoke-check";

const DAY = "2026-12-14";

/**
 * Two Exercises of the seeded gold map are made an old exam; its Mock exam is
 * prepared, started, answered and handed in, and the feedback runs. Checks
 * plumbing only: one task per Exercise with its steps, an answer with a
 * judgement, every call has a cost and handing in again makes no call. Whether
 * the tasks and the feedback are good is judged by the maintainer.
 */
export const mockSmoke: SmokeCheck = {
  name: "mock",
  usage: `pnpm smoke mock (two Exercises of the seeded ${GOLD_SLUG} map as a Mock exam, answered and handed in)`,
  maxCalls: 10,
  async run({ supabase, studentId }) {
    const courseId = await seedSnapshot(
      supabase,
      GOLD_SLUG,
      await readSnapshot(GOLD_SLUG),
      studentId,
      42,
    );
    const fail = (error: { message: string } | null) => {
      if (error) throw new Error(error.message);
    };
    const owned = { owner: studentId, course_id: courseId };
    const exercises = await supabase
      .from("exercises")
      .select("id")
      .eq("course_id", courseId)
      .order("position")
      .limit(2);
    fail(exercises.error);
    if (exercises.data!.length < 2)
      throw new Error("The gold map has fewer than 2 Exercises.");

    const exam = await supabase
      .from("exams")
      .insert({
        ...owned,
        name: "Old exam",
        position: 0,
        confirmed: true,
        reserved: true,
      })
      .select("id")
      .single();
    fail(exam.error);
    for (const [position, exercise] of exercises.data!.entries()) {
      fail(
        (
          await supabase
            .from("exercises")
            .update({ exam_id: exam.data!.id, position })
            .eq("id", exercise.id)
        ).error,
      );
    }
    const run = await supabase
      .from("exam_runs")
      .insert({ ...owned, exam_id: exam.data!.id, minutes: 10 })
      .select("id")
      .single();
    fail(run.error);
    const runId = run.data!.id;

    // `start` needs the workflow runtime: the check runs the workflows directly.
    await prepareExamRun(runId);
    const client = await signInAsUser(supabase, studentId);
    const started = await supabase
      .from("exam_runs")
      .update({ started_at: new Date().toISOString(), started_on: DAY })
      .eq("id", runId)
      .select("id");
    fail(started.error);
    const prepared = await loadExamRun(client, runId);
    let saved = 0;
    for (const task of prepared?.tasks ?? []) {
      if (
        await saveExamAnswer(client, {
          runId,
          taskId: task.id,
          text: "I would start from the definition.",
          photos: [],
        })
      )
        saved += 1;
    }
    // Outside the workflow runtime `start` of the feedback fails and is logged
    // as such: the check grades the run itself below.
    const logged = console.error;
    console.error = () => {};
    const handedIn = await handInMockExam(client, runId);
    await gradeExamRun(runId);

    const callCount = async () => {
      const { count, error } = await supabase
        .from("ai_usage")
        .select("id", { count: "exact", head: true })
        .eq("owner", studentId);
      fail(error);
      return count ?? 0;
    };
    const before = await callCount();
    const again = await handInMockExam(client, runId);
    console.error = logged;
    await gradeExamRun(runId);
    const after = await callCount();

    const graded = await loadExamRun(client, runId);
    const judgedSteps = (graded?.tasks ?? []).flatMap((task) =>
      (task.judgement ?? []).filter((line) => line.step !== null),
    );
    const usage = await supabase
      .from("ai_usage")
      .select("cost_usd")
      .eq("owner", studentId);
    fail(usage.error);

    return [
      result(
        "one task per Exercise, with its steps",
        prepared?.tasks.length === 2 &&
          prepared.tasks.every(
            (task) => task.statement.trim() !== "" && task.parts.length > 0,
          ),
        `${prepared?.tasks.length ?? 0} tasks`,
      ),
      result(
        "the run starts, takes two answers and is handed in",
        started.data!.length === 1 && saved === 2 && handedIn,
        `started ${started.data!.length === 1}, ${saved} saved, handed in ${handedIn}`,
      ),
      result(
        "each answer has a judgement and the run is graded",
        graded?.gradedAt != null &&
          graded.tasks.every((task) => task.judgement !== null),
        graded?.tasks.map((task) => task.result).join(", "),
      ),
      result(
        "each judged step has its flaws, and its judgement follows from them",
        judgedSteps.length > 0 &&
          judgedSteps.every((line) => {
            if (!line.flaws) return false;
            const judgement = judgementOf(line.flaws);
            // Every final answer right lifts a wrong step to a slip.
            return (
              line.judgement === judgement ||
              (judgement === "wrong" && line.judgement === "slip")
            );
          }),
        judgedSteps
          .map(
            (line) =>
              `${line.judgement} (${line.flaws?.map((f) => f.kind).join("+") || "none"})`,
          )
          .join(", "),
      ),
      result(
        "every call has a cost",
        usage.data!.length > 0 && usage.data!.every((u) => u.cost_usd !== null),
      ),
      result(
        "handing in again makes no call",
        !again && after === before,
        `${before} calls before, ${after} after`,
      ),
    ];
  },
};

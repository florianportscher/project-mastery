import {
  askForHelp,
  correctAnswer,
  handInAnswer,
  prepareTasks,
} from "@/features/tasks/server";
import { askOwnQuestion } from "@/features/chapters/server";
import { signInAsUser } from "@/lib/supabase/admin";
import { GOLD_SLUG } from "./gold-course";
import { readSnapshot, seedSnapshot } from "./gold-seed";
import { result, type SmokeCheck } from "./smoke-check";

const DAY = "2026-12-14";

/**
 * Two tasks on the seeded gold map, an Exercise as printed and another one,
 * prepared in one workflow; a second preparation; an answer with its
 * feedback and correction, a hint, an own question, and a short question
 * about a given mistake. Checks plumbing
 * only: the rows have their shape, every call has a cost and the second
 * preparation makes none.
 * What the tasks and the feedback say is judged by the maintainer.
 */
export const tasksSmoke: SmokeCheck = {
  name: "tasks",
  usage: `pnpm smoke tasks (an Exercise and a new task, an answer with its correction, a hint, an own question and a short question on the seeded ${GOLD_SLUG} map)`,
  // The own question adds a search and an `own-start` call, the short
  // question a `tasks` and a `solve` call.
  maxCalls: 14,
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
    const rows = <T>(response: {
      data: T[] | null;
      error: { message: string } | null;
    }): T[] => {
      fail(response.error);
      return response.data ?? [];
    };
    const row = <T>(response: {
      data: T;
      error: { message: string } | null;
    }): NonNullable<T> => {
      fail(response.error);
      return response.data!;
    };
    const links = rows(
      await supabase
        .from("exercise_kcs")
        .select("exercise_id, kc_id")
        .eq("course_id", courseId),
    );
    // An Exercise whose KCs a chapter taught, and a KC outside it.
    const exerciseId = links[0]?.exercise_id;
    const taught = links
      .filter((link) => link.exercise_id === exerciseId)
      .map((link) => link.kc_id)
      .slice(0, 4);
    const kcs = rows(
      await supabase
        .from("kcs")
        .select("id")
        .eq("course_id", courseId)
        .is("retired_at", null)
        .order("position"),
    );

    const [other, helped] = kcs.filter((kc) => !taught.includes(kc.id));
    if (!exerciseId || !other || !helped)
      throw new Error("The gold map has no Exercise and two more KCs.");

    const owned = { owner: studentId, course_id: courseId };
    const session = row(
      await supabase
        .from("sessions")
        .insert({ ...owned, started_on: DAY })
        .select("id")
        .single(),
    );

    const chapter = row(
      await supabase
        .from("chapters")
        .insert({ ...owned, text: "A chapter." })
        .select("id")
        .single(),
    );

    fail(
      (
        await supabase.from("chapter_kcs").insert(
          taught.map((kcId, position) => ({
            ...owned,
            chapter_id: chapter.id,
            kc_id: kcId,
            position,
          })),
        )
      ).error,
    );

    const callCount = async () => {
      const { count, error } = await supabase
        .from("ai_usage")
        .select("id", { count: "exact", head: true })
        .eq("owner", studentId);
      fail(error);
      return count ?? 0;
    };
    const request = {
      sessionId: session.id,
      groups: [taught, [other.id]],
    };
    await prepareTasks(request);
    // A group the provider refused (overload) stays unprepared; this run
    // prepares it, so the count below sees only the idempotent run.
    await prepareTasks(request);
    const before = await callCount();
    await prepareTasks(request);
    const after = await callCount();

    const prepared = rows(
      await supabase
        .from("tasks")
        .select(
          "id, kind, statement, steps, solution, final_answers, task_kcs(kc_id)",
        )
        .eq("session_id", session.id)
        .neq("kind", "quick"),
    );

    const exercise = prepared.find((task) => task.kind === "exercise");

    const client = await signInAsUser(supabase, studentId);
    const target = exercise ?? prepared[0];
    let corrected: string = "none";
    let hint: string = "none";
    if (target) {
      const first = await handInAnswer(client, target.id, {
        text: "I don't know how to start.",
        photos: [],
        day: DAY,
      });
      corrected = first.kind;
      if (first.kind === "judged" && !first.settled) {
        corrected = (
          await correctAnswer(client, target.id, {
            text: "Maybe the first step is to use the definition.",
            photos: [],
            day: DAY,
          })
        ).kind;
      }
    }
    const second = prepared.find((t) => t.id !== target?.id);
    if (second) {
      hint = (
        await askForHelp(client, second.id, { question: null, answer: "" })
      ).kind;
    }

    // An own question about the first KC, answered from the Materials.
    const kcName = row(
      await supabase.from("kcs").select("name").eq("id", taught[0]!).single(),
    ).name;
    const own = await askOwnQuestion(
      client,
      { studentId, courseId },
      `What is ${kcName}?`,
    );

    // A task where the Student needed help on a third KC, then its short question.
    const helpedTask = row(
      await supabase
        .from("tasks")
        .insert({
          ...owned,
          session_id: session.id,
          earlier: true,
          kind: "new",
          statement: "An earlier task.",
          steps: [{ kcId: helped.id, shows: "The definition.", part: null }],
        })
        .select("id")
        .single(),
    );
    const helpedAnswer = row(
      await supabase
        .from("answers")
        .insert({ ...owned, task_id: helpedTask.id, text: "With a hint." })
        .select("id")
        .single(),
    );
    fail(
      (
        await supabase.from("results").insert({
          ...owned,
          answer_id: helpedAnswer.id,
          kc_id: helped.id,
          verdict: "with_help",
          day: DAY,
          mistake: "Mixed up the condition with its conclusion.",
        })
      ).error,
    );
    await prepareTasks({
      sessionId: session.id,
      groups: [[helped.id]],
      earlier: true,
      short: [helped.id],
    });
    const shortTasks = rows(
      await supabase
        .from("tasks")
        .select("steps, task_kcs(kc_id)")
        .eq("session_id", session.id)
        .eq("kind", "short"),
    );

    const answers = rows(
      await supabase
        .from("answers")
        .select("id, judgement, corrected_judgement, results(verdict, kc_id)")
        .eq("owner", studentId)
        .eq("task_id", target?.id ?? crypto.randomUUID()),
    );
    const usage = rows(
      await supabase.from("ai_usage").select("cost_usd").eq("owner", studentId),
    );
    const answer = answers[0];

    return [
      result(
        "an Exercise and a second task are stored with steps and KCs",
        Boolean(exercise) &&
          prepared.length === 2 &&
          prepared.every(
            (task) =>
              task.statement.trim() !== "" &&
              Array.isArray(task.steps) &&
              Array.isArray(task.final_answers) &&
              task.task_kcs.length > 0,
          ),
        prepared.map((task) => task.kind).join(", "),
      ),
      result(
        "every step of a task with parts has a part, and no stored text holds {{",
        prepared.every((task) => {
          const steps = Array.isArray(task.steps)
            ? (task.steps as Array<{ part?: unknown }>)
            : [];
          const parts = steps.filter((step) => typeof step.part === "string");
          return (
            (parts.length === 0 || parts.length === steps.length) &&
            !JSON.stringify([
              task.statement,
              task.steps,
              task.solution,
            ]).includes("{{")
          );
        }),
      ),
      result(
        "the answer has a judgement, and a verdict once settled",
        Boolean(answer?.judgement) &&
          (answer!.results.length > 0 || answer!.corrected_judgement === null),
        `${corrected}, ${answer?.results.length ?? 0} verdicts`,
      ),
      result("a hint is stored", hint === "replied", hint),
      result(
        "an own question gets a reply and its KCs",
        own.kind === "reply" && own.reply.trim() !== "",
        own.kind === "reply" ? `${own.kcIds.length} KCs` : own.kind,
      ),
      result(
        "a short question about a given mistake is stored with one step",
        shortTasks.length === 1 &&
          Array.isArray(shortTasks[0]!.steps) &&
          shortTasks[0]!.steps.length === 1 &&
          shortTasks[0]!.task_kcs[0]?.kc_id === helped.id,
        `${shortTasks.length} short tasks, ${
          Array.isArray(shortTasks[0]?.steps) ? shortTasks[0].steps.length : 0
        } steps`,
      ),
      result(
        "every call has a cost",
        usage.length > 0 && usage.every((u) => u.cost_usd !== null),
      ),
      result(
        "a second preparation makes no call",
        after === before,
        `${before} calls before, ${after} after`,
      ),
    ];
  },
};

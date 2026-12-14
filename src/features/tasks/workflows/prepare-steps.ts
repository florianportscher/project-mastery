import "server-only";
import { RetryableError } from "workflow";
import { loadCourseLanguage } from "@/features/ingestion/server";
import {
  checkEachAnswer,
  isReadableAnswer,
  type AnswerKey,
} from "@/features/knowledge-map/server";
import {
  chooseTask,
  computePriorities,
  leftOutKcIds,
  loadKcStates,
  loadPlanInput,
  loadSources,
  type CourseSources,
  type TaskChoice,
} from "@/features/plan/server";
import { solveSchema, solveSettings } from "@/features/tasks/ai/solve";
import {
  tasksSchema,
  tasksSettings,
  type TasksJob,
  type TasksOutput,
} from "@/features/tasks/ai/tasks";
import { mathRunner } from "@/features/tasks/server/math-runner";
import { resolveAnswers } from "@/features/tasks/server/program-answers";
import {
  earlierTasks,
  pagesText,
} from "@/features/tasks/workflows/prepare-input";
import {
  meteredStream,
  RATE_LIMITED_STEP_RETRIES,
} from "@/features/usage/server";
import { paceCall } from "@/lib/ai/pacing";
import { createAdminClient } from "@/lib/supabase/admin";
import { failed } from "@/lib/supabase/failed";
import type { AdminSupabase } from "@/lib/supabase/types";

/** Calls a Student doesn't wait for leave this many of each minute free. */
const LEFT_FREE = 2;

/** `tasks` prepares at most this many at once. */
const MOST_TASKS = 4;

export type PrepareRequest = {
  sessionId: string;
  /** Up to four groups of KCs, one task each: a chapter's KCs or a mixed group. */
  groups: string[][];
  /** The groups come from earlier days (#628). */
  earlier?: boolean;
  /** An own task of the session, stored as sent, whose steps are still missing. */
  ownTaskId?: string;
};

/** The Student's own exercise, stored with its statement. */
type OwnChoice = { kind: "own"; taskId: string; statement: string };

/** One task to prepare. */
export type Job = {
  /** The KCs the task tests: the group's, or all of the Exercise's. */
  kcIds: string[];
  choice: TaskChoice | OwnChoice;
  /** Why the last draft was not used; null on the first try. */
  retry: string | null;
  /** The task comes from earlier days. */
  earlier?: boolean;
};

/** A step of a task's solution: its KC and what an answer must show. */
type TaskStep = { kcId: string; shows: string };

/** A task as `tasks` drafted it, with its numbers computed. */
export type Draft =
  | {
      ok: true;
      kind: "exercise" | "new" | "short" | "own";
      exerciseId: string | null;
      statement: string;
      /** Stored references of its pictures. */
      pictures: string[];
      /** What its pictures show, for `solve`. */
      pictureDescriptions: string[];
      steps: TaskStep[];
      solution: string | null;
      finalAnswers: AnswerKey[];
      /** Whether `solve` compares its final answers. */
      compare: boolean;
      /** Why its KCs can't be tested in writing; null when they can. */
      untestable: string | null;
    }
  | { ok: false; error: string };

type Session = {
  id: string;
  owner: string;
  course_id: string;
  started_on: string;
};

async function loadSession(
  supabase: AdminSupabase,
  sessionId: string,
): Promise<Session> {
  const { data, error } = await supabase
    .from("sessions")
    .select("id, owner, course_id, started_on")
    .eq("id", sessionId)
    .single();
  if (error) failed("Loading the session", error);
  return data;
}

const callScope = (session: Session, traceName: string) => ({
  studentId: session.owner,
  task: "tutoring" as const,
  traceName,
  metadata: { courseId: session.course_id, sessionId: session.id },
});

/**
 * A call's answer; null when it failed, timed out, gave no valid answer
 * or met the Daily limit. The rate limit's retry is the step's.
 */
async function call<T>(name: string, run: () => Promise<T | null>) {
  try {
    return await run();
  } catch (error) {
    if (RetryableError.is(error)) throw error;
    console.warn(
      `The ${name} call failed: ${error instanceof Error ? error.message : String(error)}`,
    );
    return null;
  }
}

/**
 * A job for each group that no open task of the session covers yet, with
 * the design's choice of a task: a real Exercise whose KCs were all taught
 * or are at least With help, else a new task by the AI. No Exercise is used
 * twice, and none that `skipped` holds: one that waits or is still drafted.
 */
export async function chooseJobs(
  request: PrepareRequest,
  skipped: readonly string[],
): Promise<Job[]> {
  "use step";
  const supabase = createAdminClient();
  const session = await loadSession(supabase, request.sessionId);
  const courseId = session.course_id;
  if (request.ownTaskId) {
    const own = await supabase
      .from("tasks")
      .select("id, statement, steps, task_kcs(kc_id)")
      .eq("id", request.ownTaskId)
      .eq("session_id", session.id)
      .eq("kind", "own")
      .maybeSingle();
    if (own.error) failed("Loading the own task", own.error);
    if (!own.data || own.data.steps !== null) return [];
    return [
      {
        kcIds: own.data.task_kcs.map((link) => link.kc_id),
        choice: {
          kind: "own",
          taskId: own.data.id,
          statement: own.data.statement,
        },
        retry: null,
      },
    ];
  }
  const [open, used, taught, { input, examDate }] = await Promise.all([
    supabase
      .from("tasks")
      .select("id, answers(id, results(id)), task_kcs(kc_id)")
      .eq("session_id", session.id)
      .neq("kind", "quick"),
    supabase
      .from("tasks")
      .select("exercise_id")
      .eq("course_id", courseId)
      .eq("kind", "exercise"),
    supabase.from("chapter_kcs").select("kc_id").eq("course_id", courseId),
    loadPlanInput(supabase, courseId),
  ]);
  if (open.error) failed("Loading the session's tasks", open.error);
  if (used.error) failed("Loading the used Exercises", used.error);
  if (taught.error) failed("Loading the taught KCs", taught.error);
  // A task is done once its answer has verdicts; help alone leaves it open.
  const covered = new Set(
    open.data
      .filter((task) => !task.answers.some((a) => a.results.length > 0))
      .flatMap((task) => task.task_kcs.map((link) => link.kc_id)),
  );
  const groups = request.groups
    .filter((group) => group.some((id) => !covered.has(id)))
    .slice(0, MOST_TASKS);
  if (groups.length === 0) return [];

  const [states, sources] = await Promise.all([
    loadKcStates(supabase, courseId, examDate),
    loadSources(supabase, courseId, groups.flat()),
  ]);
  const priorities = new Map(
    [...computePriorities(input, leftOutKcIds(input))].map(
      ([id, { priority }]) => [id, priority] as const,
    ),
  );
  const usedIds = new Set(used.data.flatMap((row) => row.exercise_id ?? []));
  const taughtIds = new Set(taught.data.map((row) => row.kc_id));
  const exercise = new Map(sources.exercises.map((e) => [e.id, e]));
  return groups.map((kcIds) => {
    const choice = chooseTask({
      kcIds,
      exercises: sources.exercises,
      used: usedIds,
      waiting: new Set(skipped),
      taught: taughtIds,
      states,
      priorities,
    });
    const earlier = request.earlier === true;
    if (choice.kind === "new") return { kcIds, choice, retry: null, earlier };
    usedIds.add(choice.exerciseId);
    return {
      kcIds: exercise.get(choice.exerciseId)!.kcIds,
      choice,
      retry: null,
      earlier,
    };
  });
}
chooseJobs.maxRetries = RATE_LIMITED_STEP_RETRIES;

/**
 * Drafts every job with one `tasks` call and computes each draft's numbers
 * with the math runner. Null when the call failed or met the Daily limit;
 * a job the call left out, or whose program failed, gets an error.
 */
export async function draftTasks(
  sessionId: string,
  jobs: readonly Job[],
): Promise<Draft[] | null> {
  "use step";
  const supabase = createAdminClient();
  const session = await loadSession(supabase, sessionId);
  const allKcIds = [...new Set(jobs.flatMap((job) => job.kcIds))];
  const [sources, language, kcRows, earlier] = await Promise.all([
    loadSources(supabase, session.course_id, allKcIds),
    loadCourseLanguage(supabase, session.course_id),
    supabase
      .from("kcs")
      .select("id, name, description")
      .eq("course_id", session.course_id)
      .in("id", allKcIds),
    Promise.all(jobs.map((job) => earlierTasks(supabase, job.kcIds))),
  ]);
  if (kcRows.error) failed("Loading the KCs", kcRows.error);
  const kcs = allKcIds.flatMap(
    (id) => kcRows.data.find((kc) => kc.id === id) ?? [],
  );
  const number = new Map(kcs.map((kc, i) => [kc.id, i + 1]));
  const exercise = new Map(sources.exercises.map((e) => [e.id, e]));

  const inputJobs: TasksJob[] = jobs.map((job, i) => {
    const base = {
      kcs: job.kcIds.flatMap((id) => number.get(id) ?? []),
      earlier: earlier[i]!,
      retry: job.retry,
    };
    if (job.choice.kind === "own") {
      return { ...base, kind: "own", statement: job.choice.statement };
    }
    if (job.choice.kind === "exercise") {
      const printed = exercise.get(job.choice.exerciseId)!;
      return {
        ...base,
        kind: "exercise",
        statement: printed.statement,
        solution: printed.solution,
        pictures: printed.pictures.map((p) => p.description),
      };
    }
    const model = exercise.get(job.choice.modelExerciseId ?? "");
    return {
      ...base,
      kind: "new",
      model: model
        ? { statement: model.statement, solution: model.solution }
        : null,
    };
  });

  await paceCall(LEFT_FREE);
  const answer = await call("tasks", () =>
    meteredStream(supabase, callScope(session, "tasks"), {
      ...tasksSettings({
        language: language.name,
        kcs: kcs.map(({ name, description }) => ({ name, description })),
        pages: pagesText(sources),
        jobs: inputJobs,
      }),
      maxRetries: 0,
    }).then(async (result) => result && tasksSchema.parse(await result.output)),
  );
  if (!answer) return null;

  return Promise.all(
    jobs.map(async (job, i): Promise<Draft> => {
      const task = answer.tasks.find((t) => t.job === i + 1);
      if (!task) {
        return { ok: false as const, error: "No task came back for this job." };
      }
      return toDraft(job, task, {
        kcId: (n) => kcs[n - 1]?.id,
        exercise: (id) => exercise.get(id),
      });
    }),
  );
}
draftTasks.maxRetries = RATE_LIMITED_STEP_RETRIES;

type Lookup = {
  kcId: (number: number) => string | undefined;
  exercise: (id: string) => CourseSources["exercises"][number] | undefined;
};

/** One task of the call as a draft, its placeholders filled in. */
async function toDraft(
  job: Job,
  task: TasksOutput["tasks"][number],
  lookup: Lookup,
): Promise<Draft> {
  const own = job.choice.kind === "own" ? job.choice : null;
  const printed =
    job.choice.kind === "exercise"
      ? lookup.exercise(job.choice.exerciseId)
      : own
        ? {
            statement: own.statement,
            solution: null,
            finalAnswers: null,
            pictures: [],
          }
        : undefined;
  const kind = own
    ? "own"
    : printed
      ? "exercise"
      : task.short
        ? "short"
        : "new";
  const exerciseId =
    job.choice.kind === "exercise"
      ? job.choice.exerciseId
      : job.choice.kind === "new"
        ? job.choice.modelExerciseId
        : null;
  const untestable = task.untestable?.trim() || null;
  if (untestable) {
    return {
      ok: true,
      kind: "new",
      exerciseId,
      statement: untestable,
      pictures: [],
      pictureDescriptions: [],
      steps: [],
      solution: null,
      finalAnswers: [],
      compare: false,
      untestable,
    };
  }

  const ownKcs = new Set(job.kcIds);
  const steps = task.steps.flatMap((step) => {
    const kcId = lookup.kcId(step.kc);
    return kcId && ownKcs.has(kcId) && step.shows.trim()
      ? [{ kcId, shows: step.shows.trim() }]
      : [];
  });
  if (steps.length === 0) {
    return {
      ok: false,
      error:
        "It had no steps, each with a KC of the job and what an answer must show.",
    };
  }
  const statement = printed ? printed.statement : task.statement.trim();
  if (!statement) return { ok: false, error: "It had no statement." };
  const solution = printed?.solution ?? (task.solution.trim() || null);
  const resolved = await resolveAnswers(
    mathRunner,
    task.program,
    task.finalAnswers,
    [printed ? "" : statement, solution ?? "", ...steps.map((s) => s.shows)],
  );
  if (!resolved.ok) return resolved;
  const [filledStatement, filledSolution, ...shows] = resolved.texts;
  const pictures = printed
    ? [...new Set(task.pictures)].flatMap((n) => printed.pictures[n - 1] ?? [])
    : [];
  const finalAnswers = printed?.solution
    ? (printed.finalAnswers ?? resolved.keys)
    : resolved.keys;
  return {
    ok: true,
    kind,
    exerciseId,
    statement: printed ? statement : filledStatement!,
    pictures: pictures.map((p) => p.ref),
    pictureDescriptions: pictures.map((p) => p.description),
    steps: steps.map((step, i) => ({ ...step, shows: shows[i]! })),
    solution: printed?.solution ?? (filledSolution || null),
    finalAnswers,
    // A printed solution is trusted; a key code can't read can't be compared.
    compare:
      !printed?.solution &&
      finalAnswers.some((key) => isReadableAnswer(key.value)),
    untestable: null,
  };
}

/** Whether an independent solution reached the draft's final answers. */
export type Compared = { agreed: true } | { agreed: false; problem: string };

/**
 * Solves a draft with `solve`, which sees only its statement, and compares
 * the two final answers with the answer check. A value missing or
 * different, a failed program or a failed call is a disagreement; a value
 * code can't compare is not.
 */
export async function solveDraft(
  sessionId: string,
  draft: Extract<Draft, { ok: true }>,
): Promise<Compared> {
  "use step";
  const supabase = createAdminClient();
  const session = await loadSession(supabase, sessionId);
  const language = await loadCourseLanguage(supabase, session.course_id);
  const keys = draft.finalAnswers;

  await paceCall(LEFT_FREE);
  const answer = await call("solve", () =>
    meteredStream(supabase, callScope(session, "solve"), {
      ...solveSettings({
        language: language.name,
        statement: draft.statement,
        pictures: draft.pictureDescriptions,
        labels: keys.map((key) => key.label),
      }),
      maxRetries: 0,
    }).then(async (result) => result && solveSchema.parse(await result.output)),
  );
  if (!answer) {
    return {
      agreed: false,
      problem: "An independent solution could not be made.",
    };
  }
  const solved = await resolveAnswers(
    mathRunner,
    answer.program,
    answer.finalAnswers,
    [],
  );
  if (!solved.ok) {
    return {
      agreed: false,
      problem: `An independent solution could not be computed: ${solved.error}`,
    };
  }
  const checks = checkEachAnswer(keys, solved.keys);
  const differing = keys.flatMap((key, i) => {
    if (checks[i] === "match" || checks[i] === "unchecked") return [];
    const other = solved.keys.find((k) => k.label === key.label);
    return [
      `${key.label}: ${key.value} here, ${other?.value ?? "nothing"} there`,
    ];
  });
  if (differing.length === 0) return { agreed: true };
  return {
    agreed: false,
    problem: `An independent solution reached other final answers (${differing.join("; ")}). Work the task out again with care, and make sure the statement gives everything needed for one clear result.`,
  };
}
solveDraft.maxRetries = RATE_LIMITED_STEP_RETRIES;

/**
 * Stores a prepared task of the session with its KCs. A task whose KCs
 * can't be tested in writing is stored as answered, with the verdict
 * `untestable` for each KC, so the app says so and leaves them out.
 */
export async function storeTask(
  sessionId: string,
  job: Job,
  draft: Extract<Draft, { ok: true }>,
): Promise<void> {
  "use step";
  const supabase = createAdminClient();
  const session = await loadSession(supabase, sessionId);
  const owned = { owner: session.owner, course_id: session.course_id };
  if (job.choice.kind === "own") {
    // Stored as sent: only its steps and solution are new.
    const { error } = await supabase
      .from("tasks")
      .update({
        steps: draft.steps,
        solution: draft.solution,
        final_answers: draft.finalAnswers,
      })
      .eq("id", job.choice.taskId);
    if (error) failed("Storing the own task's steps", error);
    return;
  }
  const task = await supabase
    .from("tasks")
    .insert({
      ...owned,
      session_id: session.id,
      earlier: job.earlier === true,
      kind: draft.kind,
      exercise_id: draft.exerciseId,
      statement: draft.statement,
      pictures: draft.pictures,
      steps: draft.steps,
      solution: draft.solution,
      final_answers: draft.finalAnswers,
    })
    .select("id")
    .single();
  if (task.error) failed("Storing a task", task.error);
  const links = await supabase.from("task_kcs").insert(
    job.kcIds.map((kcId) => ({
      ...owned,
      task_id: task.data.id,
      kc_id: kcId,
    })),
  );
  if (links.error) failed("Storing a task's KCs", links.error);
  if (!draft.untestable) return;

  const answer = await supabase
    .from("answers")
    .insert({ ...owned, task_id: task.data.id })
    .select("id")
    .single();
  if (answer.error) failed("Storing an untestable task's answer", answer.error);
  const results = await supabase.from("results").insert(
    job.kcIds.map((kcId) => ({
      ...owned,
      answer_id: answer.data.id,
      kc_id: kcId,
      verdict: "untestable",
      day: session.started_on,
      mistake: draft.untestable!.slice(0, 500),
    })),
  );
  if (results.error) failed("Storing the untestable verdicts", results.error);
}
storeTask.maxRetries = RATE_LIMITED_STEP_RETRIES;

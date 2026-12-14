import "server-only";
import { Output } from "ai";
import { z } from "zod";
import { aiTask } from "@/lib/ai/models";

type InputKc = { name: string; description: string };

type JobBase = {
  /** The numbers of its KCs in the call's list. */
  kcs: number[];
  /** The last two tasks on these KCs, so a new one asks something else. */
  earlier: string[];
  /** Why the last draft for this job was not used; null on the first try. */
  retry: string | null;
  /** The last round: no program, no placeholders, no final answers. */
  noProgram: boolean;
};

/** A real Exercise of the Course, as printed. */
type ExerciseJob = JobBase & {
  kind: "exercise";
  statement: string;
  /** Its printed solution; null without one. */
  solution: string | null;
  /** The pictures on its pages, numbered from 1. */
  pictures: string[];
};

/** A new task by the AI, with the closest real Exercise as its model. */
type NewJob = JobBase & {
  kind: "new";
  model: { statement: string; solution: string | null } | null;
};

/** An exercise the Student sent as a photo, as read from it. */
type OwnJob = JobBase & { kind: "own"; statement: string };

/** One short question on the spot where a KC needed help last time. */
type ShortJob = JobBase & {
  kind: "short";
  /** The mistake made there, or what the step that was hinted had to show. */
  about: string;
};

export type TasksJob = ExerciseJob | NewJob | OwnJob | ShortJob;

export type TasksInput = {
  /** The Course language, an English name such as German. */
  language: string;
  /** Every job's KCs, numbered from 1. */
  kcs: InputKc[];
  /** The text of the pages the KCs come from. */
  pages: string;
  /** Numbered from 1. */
  jobs: TasksJob[];
};

const answerSchema = z.object({
  label: z.string().describe('What it is, such as "Thrust" or "x".'),
  value: z
    .string()
    .describe(
      "With a program: the program variable that holds it. Without one: the value as a mathjs expression, such as `17.5 kN`, `[[1, 2], [0, 1]]`, `n + 1` or `3 + 4i`.",
    ),
  unit: z
    .string()
    .nullable()
    .describe(
      "With a program: the unit of a number, such as kN; null for a plain number, a vector, a matrix or a complex number. Without a program: null.",
    ),
  anyOrder: z.boolean().describe("A list whose order does not matter."),
});

export const tasksSchema = z.object({
  tasks: z.array(
    z.object({
      job: z.number().int().describe("The number of the job."),
      short: z
        .boolean()
        .describe(
          "True for a new task that is a handful of short questions on what has to be known by heart.",
        ),
      statement: z
        .string()
        .describe(
          "A new task's statement as the Student reads it, Markdown with LaTeX. Empty for a real Exercise.",
        ),
      pictures: z
        .array(z.number().int())
        .describe(
          "A real Exercise: the numbers of the pictures on its pages that belong to it. Empty for a new task.",
        ),
      steps: z.array(
        z.object({
          kc: z.number().int().describe("The number of the step's KC."),
          part: z
            .string()
            .nullable()
            .describe(
              'The task\'s own label of the part this step solves, such as "a)", "b)" or "1."; null when the task has no parts.',
            ),
          shows: z
            .string()
            .describe(
              "What an answer must show to get this step right for this task, in one sentence.",
            ),
        }),
      ),
      solution: z
        .string()
        .describe(
          "The worked solution, step by step, Markdown with LaTeX. Empty for a real Exercise with a printed solution.",
        ),
      program: z
        .string()
        .nullable()
        .describe("The mathjs program; null without numbers."),
      finalAnswers: z.array(answerSchema),
      untestable: z
        .string()
        .nullable()
        .describe(
          "Null, or in one sentence why these KCs can't be tested in writing at all.",
        ),
    }),
  ),
});

export type TasksOutput = z.infer<typeof tasksSchema>;

/** The rules for numbers, shared with the `solve` call. */
export const PROGRAM_RULES = `Numbers come from code, never from your own arithmetic. When the solution has numbers, write a mathjs program: one assignment per line, units inline, such as \`mass_flow = 40 kg/s\`, \`thrust = mass_flow * (600 m/s - 250 m/s)\`, \`thrust_kN = to(thrust, kN)\`. It assigns every given value and computes every intermediate and final result from them. Never write a variable name that you also use as a unit in the program (the variable m with 300 m/s): use mass, time, mass_flow. Convert with to(value, unit); dividing by a unit drops it. Vectors, matrices and complex numbers are values too: \`v = [2, -3]\`, \`M = [[1, 2], [0, 1]]\`, \`z = 3 + 4i\`. List each final answer as the program variable that holds it and its unit. Without numbers, such as a proof or an explanation, the program is null.`;

const TASKS_INSTRUCTIONS = `You prepare tasks a Student solves from memory, on paper, to practise the KCs of their Course (a KC is one thing to master). You get numbered jobs, each for some of the numbered KCs, and the pages the KCs come from. Return one task for each job.

Every task has:
- steps: its solution in steps. Each step names the number of one KC of the job and what an answer must show to get it right. A step says what to show for this task (the quantity, the object, the result), not what its KC is about in general. For an open task (an argument, an essay, a design), the steps are the points a good answer makes; say so where several positions can be right.
- Parts: when the task has lettered or numbered parts (a), b), 1., 2.), every part has at least one step, with the task's own label in part, and so has every required result and every drawing it asks for (a drawing is a step too). Write the worked solution under the same labels. A task without parts has null in part.
- finalAnswers: each final result code can compare: a number with its unit, a vector, a matrix, a complex number or a formula. A proof, an explanation or a choice has none.

A real Exercise (kind "exercise"):
- It stays as printed: leave the statement empty.
- With a printed solution, take the steps and final answers from it and leave the solution empty. Without one, write the worked solution yourself.
- pictures: the numbers of the pictures on its pages that belong to this Exercise, none if no picture does.

The Student's own exercise (kind "own"): it stays as they sent it, so leave the statement empty and write the worked solution.

A new task (kind "new"):
- Write it as the Course's examiner would, in the Course language: the model Exercise's notation, phrasing and kind of context. Address the Student as the chapters do ("du" in German, "tu" in French, "you" in English), never in the third person or with "man". One clear question, nothing that only tests reading the statement.
- The statement must be solvable as written: every value, condition and relation needed is stated in words or symbols. You cannot draw: never refer to a sketch, figure, picture or table that is not in the statement; describe the situation in words instead.
- Test the KCs, not arithmetic stamina. Physically and mathematically sensible values and results.
- Ask for something other than the earlier tasks on these KCs: apply, explain, compare, find the mistake, work backwards, or a new situation.
- For what has to be known by heart (definitions, names, facts, rules), write about five short questions as one task, numbered, and set short; one step for each question.
- If the KCs can't be tested in writing at all, because they need speaking, a lab or a device, say why in untestable and leave the rest empty.

One short question (kind "short"): last time the Student needed help at one spot of this KC, named under "The spot that needed help" (the mistake they made, or what the step they got a hint for had to show). Ask one short question on exactly that spot, answered in a line or two, as for a new task: in the Course language, solvable as written, in a new situation rather than the old task again. It has exactly one step, without a part, and no other questions.

${PROGRAM_RULES} In a new task's statement, and in every solution and step, write every number, vector or matrix, given or computed, as a placeholder {{variable}} of the program, which code replaces with its value: write "the air leaves at {{exit_velocity}}", never the number or the unit yourself. Write no {{ for anything else.

If a job says why its last draft was not used, fix that.

A job marked "Last round" failed twice with numbers. Write it without a program, without placeholders and without finalAnswers (an empty list), so no number can fail:
- A new task has no numbers to compute: explain, set up, compare, find the mistake. Write it in words and with symbols.
- A real Exercise or the Student's own exercise stays as it is. Write its worked solution and steps with your own numbers, as carefully as you can.

Write in the Course language, with the terms of the KCs and LaTeX ($…$) for formulas. Keep every letter of every word, umlauts and accents included: "Körper", never "Krper".`;

const numbered = (items: string[]) =>
  items.map((item, i) => `${i + 1}. ${item}`).join("\n");

const JOB_TITLE = {
  exercise: "a real Exercise",
  new: "a new task",
  own: "the Student's own exercise",
  short: "one short question",
};

function jobText(job: TasksJob, number: number): string {
  const lines = [
    `## Job ${number}: ${JOB_TITLE[job.kind]}`,
    `KCs: ${job.kcs.join(", ")}`,
  ];
  if (job.kind === "short") {
    lines.push(`### The spot that needed help\n\n${job.about}`);
  } else if (job.kind === "own") {
    lines.push(`### The Student's exercise\n\n${job.statement}`);
  } else if (job.kind === "exercise") {
    lines.push(`### The Exercise\n\n${job.statement}`);
    lines.push(
      `### Its printed solution\n\n${job.solution ?? "None: write it yourself."}`,
    );
    if (job.pictures.length > 0) {
      lines.push(`### The pictures on its pages\n\n${numbered(job.pictures)}`);
    }
  } else if (job.model) {
    lines.push(`### The model Exercise\n\n${job.model.statement}`);
    if (job.model.solution) {
      lines.push(`### Its printed solution\n\n${job.model.solution}`);
    }
  }
  if (job.earlier.length > 0) {
    lines.push(
      `### Earlier tasks on these KCs\n\n${job.earlier.map((t) => `> ${t.replaceAll("\n", "\n> ")}`).join("\n\n")}`,
    );
  }
  if (job.retry)
    lines.push(`### Why the last draft was not used\n\n${job.retry}`);
  if (job.noProgram) {
    lines.push(
      "### Last round\n\nNo program, no placeholders, no finalAnswers.",
    );
  }
  return lines.join("\n\n");
}

/**
 * Call settings for the `tasks` call, which prepares up to four tasks at
 * once:
 *
 *   streamText({ ...tasksSettings(input) })
 */
export function tasksSettings(input: TasksInput) {
  return {
    ...aiTask("tutoring"),
    reasoning: "medium" as const,
    instructions: TASKS_INSTRUCTIONS,
    output: Output.object({ schema: tasksSchema }),
    prompt: [
      `Course language: ${input.language}`,
      `## The KCs\n\n${numbered(input.kcs.map((kc) => `**${kc.name}**: ${kc.description}`))}`,
      `## The pages they come from\n\n${input.pages || "None."}`,
      ...input.jobs.map((job, i) => jobText(job, i + 1)),
    ].join("\n\n"),
  };
}

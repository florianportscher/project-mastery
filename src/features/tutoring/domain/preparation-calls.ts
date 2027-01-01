import { z } from "zod";
import { PART_KINDS, WEIGHTS } from "@/features/tutoring/domain/course-map";
import type { RecordedCall } from "@/lib/ai/recorded-call";

/**
 * What the calls of a preparation answer, always with the numbers of what
 * they were sent. The calls ask for these forms, and the developer view reads
 * them back.
 */

const range = z.object({
  from: z.number().int(),
  to: z.number().int(),
});

export const foundPartsSchema = z.object({
  parts: z.array(
    z.object({
      title: z
        .string()
        .describe(
          "As printed, with its number, such as 'Lecture 4: Supply and demand' or 'Exam 2024'.",
        ),
      kind: z.enum(PART_KINDS),
      from: z
        .number()
        .int()
        .describe(
          "Its first passage. The part ends where the next one starts.",
        ),
    }),
  ),
});

export const ASIDE = [
  "organisation",
  "title or literature",
  "structure",
  "repeats what is elsewhere",
  "nothing to learn",
] as const;

export const cutTopicsSchema = z.object({
  place: z
    .string()
    .describe(
      "What it prints about its place in the course: its number, its date, what it builds on, what comes next. Copied, in at most 30 words, or empty.",
    ),
  plan: z
    .array(range)
    .describe(
      "Passages that print the structure of the course or of this material: a plan, an agenda, goals, a table of contents. Or empty.",
    ),
  topics: z.array(
    z.object({
      title: z.string().describe("Short, as in a table of contents."),
      question: z
        .string()
        .describe(
          "The question that its passages answer, in plain words that somebody who hasn't learned it understands. It asks for nothing they don't say.",
        ),
      passages: z.array(range).describe("All its passages, by their numbers."),
      terms: z
        .array(z.string())
        .describe(
          "Three to eight terms, methods or names that are learned here, spelled as in the passages.",
        ),
    }),
  ),
  aside: z
    .array(z.object({ passages: z.array(range), why: z.enum(ASIDE) }))
    .describe("Passages that belong to no topic."),
});

export const listTasksSchema = z.object({
  tasks: z.array(
    z.object({
      label: z.string().describe("As printed, such as 'Problem 3'."),
      from: z.number().int().describe("Its first passage."),
      to: z.number().int().describe("Its last passage."),
      questions: z.array(
        z.object({
          label: z
            .string()
            .describe(
              "As printed, such as 'b)', or empty when the task is one question.",
            ),
          points: z
            .number()
            .nullable()
            .describe(
              "The points printed for this question alone, otherwise null.",
            ),
          asks: z
            .string()
            .describe(
              "What a student has to do or know, with the method or term by its name, in at most 12 words. Never the answer.",
            ),
        }),
      ),
      points: z
        .number()
        .nullable()
        .describe("The points printed for the whole task, otherwise null."),
    }),
  ),
});

export const joinPartsSchema = z.object({
  order: z
    .array(z.number().int())
    .describe(
      "The numbers of all materials (MATERIAL 1, 2, …), not of topics, in the order a student learns them.",
    ),
  same: z
    .array(z.object({ topic: z.number().int(), again: z.number().int() }))
    .describe(
      "Pairs of topics from two materials that answer the same question, so that a student who learned one has learned the other. Usually empty.",
    ),
  announced: z
    .array(
      z.object({
        title: z.string().describe("As the plan prints it."),
        after: z
          .number()
          .int()
          .nullable()
          .describe("The material it comes after."),
      }),
    )
    .describe(
      "Parts of the course that a printed plan announces and no material here teaches.",
    ),
  needs: z
    .array(
      z.object({
        topic: z.number().int(),
        needs: z
          .array(
            z.object({
              uses: z
                .string()
                .describe(
                  "The one term, method, formula or quantity of the earlier topic, and what this topic does with it, in at most twelve words.",
                ),
              topic: z
                .number()
                .int()
                .describe("The earlier topic that teaches it."),
            }),
          )
          .describe("What it directly builds on, at most three."),
      }),
    )
    .describe("Every topic that builds on others, once."),
});

export const placeQuestionsSchema = z.object({
  placed: z.array(
    z.object({
      question: z.number().int(),
      topic: z
        .number()
        .int()
        .nullable()
        .describe(
          "The one topic whose passages teach what the question asks, or null when none does.",
        ),
    }),
  ),
});

export const matchSolutionsSchema = z.object({
  solves: z.array(
    z.object({
      solution: z
        .string()
        .describe("The label printed at the solution, such as '3 b)'."),
      from: z.number().int().describe("Its first passage."),
      to: z.number().int().describe("Its last passage."),
      question: z
        .number()
        .int()
        .nullable()
        .describe(
          "The number of the question it solves, or null when that question is not in the list.",
        ),
    }),
  ),
});

export const groupExercisesSchema = z.object({
  groups: z
    .array(
      z.object({
        group: z.string().describe("Its letter: A, B, C, …"),
        name: z
          .string()
          .describe(
            "What sort of exercises they are and where they stand, in at most five words of the course, plural.",
          ),
      }),
    )
    .describe("The groups that are not among the groups so far."),
  sorted: z
    .array(
      z.object({
        exercise: z.number().int(),
        group: z.string().describe("The letter of its group."),
      }),
    )
    .describe("Every exercise once, in their order."),
});

/** No free text: the call sees old exams that the Student may still keep. */
export const gradeExercisesSchema = z.object({
  graded: z
    .array(
      z.object({
        exercise: z.number().int(),
        minutes: z
          .number()
          .int()
          .describe("For the longest of its questions, estimated."),
        counts: z.enum(WEIGHTS),
      }),
    )
    .describe("Every exercise once, in their order."),
});

/** The tasks of a preparation, in the order they run. */
export const PREPARATION_TASKS = [
  "find_parts",
  "cut_topics",
  "list_tasks",
  "join_parts",
  "place_questions",
  "group_exercises",
  "grade_exercises",
  "match_solutions",
] as const;
export type PreparationTask = (typeof PREPARATION_TASKS)[number];

/** The first lines of a prompt about one part of a Material. */
export const partHead = (material: string, part?: string) =>
  `MATERIAL: ${material}${part && part !== material ? `\nPART: ${part}` : ""}`;

/** Which Material and part a call was about, as its prompt says. */
export function sentAbout({ sent }: RecordedCall): string {
  const [, material] = /^MATERIAL: (.+)$/m.exec(sent) ?? [];
  const [, part] = /^PART: (.+)$/m.exec(sent) ?? [];
  return [material, part].filter(Boolean).join(", ") || "the whole course";
}

/** Under which heading of a prompt a numbered field of its answer stands. */
const HEADINGS: Record<string, string[]> = {
  topic: ["TOPICS", "ANNOUNCED, NO MATERIAL YET"],
  again: ["TOPICS"],
  question: ["QUESTIONS"],
  exercise: ["EXERCISES"],
};

/**
 * What the numbers in an answer stand for, such as "topic 12" for its title,
 * taken from what the call was sent.
 */
export function namesSent({
  task,
  sent,
}: Pick<RecordedCall, "task" | "sent">): Record<string, string> {
  if (
    ![
      "join_parts",
      "place_questions",
      "group_exercises",
      "grade_exercises",
      "match_solutions",
    ].includes(task)
  ) {
    return {};
  }
  const names: Record<string, string> = {};
  let heading = "";
  for (const line of sent.split("\n")) {
    if (line === "Topics:") heading = "TOPICS";
    else if (/^[A-Z][A-Z ,]+$/.test(line)) heading = line;
    // Of a join, whose materials may print a numbered plan.
    else if (line === "" && task === "join_parts") heading = "";
    const [, number, text] = /^(\d+)\. (.+)$/.exec(line) ?? [];
    if (!number || !text) continue;
    for (const [field, headings] of Object.entries(HEADINGS)) {
      if (headings.includes(heading)) names[`${field} ${number}`] ??= text;
    }
  }
  return names;
}

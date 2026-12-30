import "server-only";
import { Output } from "ai";
import { z } from "zod";
import type { ListedPortion } from "@/features/tutoring/domain/outline";
import { aiTask } from "@/lib/ai/models";

const listedSchema = z.object({
  sections: z.array(
    z.object({
      title: z.string().describe("Number and title as printed."),
      pageFrom: z.number().int(),
      pageTo: z.number().int(),
      kind: z.enum(["lecture", "solution", "information"]),
      topics: z
        .string()
        .describe(
          "One line for each idea, method, rule, proof or term: `- <name>: <its meaning in one line; for a method also when it works and when it doesn't>`.",
        ),
      uses: z
        .string()
        .describe(
          "The ideas from other places in the course that its explanations or proofs rest on, or empty.",
        ),
      assumes: z
        .string()
        .describe("Prior knowledge the course doesn't teach, or empty."),
    }),
  ),
  tasks: z.array(
    z.object({
      title: z
        .string()
        .describe(
          "Number and title as printed, with the name of the sheet or exam.",
        ),
      pageFrom: z
        .number()
        .int()
        .describe("Where the task stands, not its solution."),
      pageTo: z.number().int(),
      kind: z.enum(["exercise", "exam"]),
      points: z.number().nullable().describe("The total, or null."),
      parts: z
        .array(
          z.object({
            label: z.string().describe("As printed, such as (a)."),
            points: z.number().nullable().describe("Its points, or null."),
            asks: z
              .string()
              .describe("What it asks for and the ideas it needs, by name."),
          }),
        )
        .describe(
          "Every question of the task that is answered on its own, in order. Empty if there is only one.",
        ),
      asks: z
        .string()
        .describe(
          "What the student has to do and which ideas they need, in one line.",
        ),
    }),
  ),
  facts: z
    .array(z.string())
    .describe(
      "Each one fact about the exam or the organisation of the course.",
    ),
});

const INSTRUCTIONS = `You list what a part of a university course's material contains, for someone who plans the course from your list alone and never sees the pages. You get the text of some pages of one document. Leave nothing out that can be learned, practised or asked in the exam.

One entry for each section, each task and each fact, in the order of the pages.

- A section is the smallest part with a heading of its own: 2.3, not chapter 2; in a script with nested headings the lowest level that has more than a few lines; on slides without numbers, the run of slides about one idea. Its kind is lecture, solution (it prints the solutions of tasks) or information (it is about the course or the exam, not the subject).
- A task is of the kind exam when it stands in an exam, also an old or a mock exam. Otherwise it is an exercise. List it only where its question is printed: a sheet with only the solutions of an exam holds solution sections and no tasks.
- Facts are: date, duration, allowed aids, points needed, scoring rules, what is printed on the exam sheet, how the topics are weighted, learning goals, what is examined and what isn't, special conventions. A date of an old exam is called that.

Title pages and tables of contents are no sections. Write in the language of the pages.`;

export function outlineCallSettings() {
  return {
    ...aiTask("outline"),
    reasoning: "medium" as const,
    maxOutputTokens: 24_000,
    instructions: INSTRUCTIONS,
    output: Output.object({ schema: listedSchema }),
  };
}

/** The answer of an outline call as entries. */
export function listedPortion(output: unknown): ListedPortion {
  const { sections, tasks, facts } = listedSchema.parse(output);
  return {
    entries: [
      ...sections.map(({ topics, ...section }) => ({
        ...section,
        type: "section" as const,
        about: topics,
        points: null,
        parts: [],
      })),
      ...tasks.map(({ asks, ...task }) => ({
        ...task,
        type: "task" as const,
        about: asks,
        uses: "",
        assumes: "",
      })),
    ],
    facts,
  };
}

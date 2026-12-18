import "server-only";
import { z } from "zod";
import {
  askSchema,
  askSettings,
  chapterSettings,
  checkSchema,
  checkSettings,
  fixSchema,
  fixSettings,
  graphCallSchema,
  graphSettings,
  ownStartSchema,
  ownStartSettings,
} from "@/features/chapters/server";
import {
  feedbackSchema,
  feedbackSettings,
  helpSchema,
  helpSettings,
  quickQuestionsSchema,
  quickQuestionsSettings,
  solveSchema,
  solveSettings,
  tasksSchema,
  tasksSettings,
} from "@/features/tasks/server";
import { briefReplySettings, briefTools } from "@/features/brief/server";
import { PROMPT_SECTIONS } from "@/features/dev-inspector/domain/prompt-parts";
import type {
  CallDescription,
  HarnessCall,
} from "@/features/dev-inspector/domain/tutoring-system";
import { modelIdFor, type AiTask } from "@/lib/ai/models";

/** A small sample input, so each prompt shows its shape. */
const PAGE = {
  ref: "M1#3",
  materialName: "Lecture 1",
  page: 3,
  text: "**Mean.** The sum of the values divided by their number.",
  pictures: [],
};
const NUMBERED = "[1] The mean of 2 and 4 is 3 ([p. 3](M1#3)).";
const KC = { name: "Mean", description: "Work out the mean of values." };
const BASIC = { name: "Sum", description: "Add up values." };
const STATEMENT = "Find the mean of 1, 5 and 6.";
const STEPS = [{ kc: "Mean", shows: "Adds the values and divides by 3: 4." }];
const SOLUTION = "(1 + 5 + 6) / 3 = 4";

/** What every call's settings have in common, as the developer area reads them. */
type Settings = {
  reasoning?: string;
  instructions?: string;
  tools?: Record<string, unknown>;
  prompt?: string;
  messages?: Array<{
    content: string | Array<{ type: string; text?: string }>;
  }>;
};

/** A Brief early on: the date asked, nothing found yet. */
const BRIEF = {
  fields: {
    examDate: "2027-02-15",
    goal: null,
    openBook: null,
    formulaSheet: null,
    calculator: null,
    similarity: null,
    goalShare: null,
    scopeConfirmed: false,
  },
  notes: null,
  mapBuilt: true,
  materials: [{ id: "m1", name: "Lecture 1", excluded: false }],
  foundExams: [
    {
      id: "e1",
      name: "Exam 2025",
      confirmed: null,
      asked: false,
      reserved: false,
    },
  ],
  exams: [],
  reservedExam: { answered: false, examIds: [] },
  language: { name: "English", source: "materials" },
  topics: [{ id: "t1", name: "Statistics", depth: 0 }],
  examScopes: [],
  adminTexts: [],
} satisfies Parameters<typeof briefReplySettings>[0];

/** The Brief's tools as its call gets them; the developer area runs none. */
const UNUSED = async () => "Not saved: only described here.";

const SETTINGS: Record<
  HarnessCall,
  { settings: () => Settings; schema: z.ZodType | null; task?: AiTask }
> = {
  "brief-reply": {
    settings: () => ({
      ...briefReplySettings(BRIEF, "/courses/sample"),
      tools: briefTools({
        saveBrief: UNUSED,
        addNote: UNUSED,
        setExamScope: UNUSED,
      }),
      prompt:
        "The conversation so far, as the Student's and the AI's messages.",
    }),
    schema: null,
    task: "brief",
  },
  chapter: {
    settings: () =>
      chapterSettings({
        language: "English",
        kcs: [{ name: "Mean", description: "Work out the mean of values." }],
        pages: [PAGE],
        exercises: [
          { statement: "Find the mean of 1, 5 and 6.", oldExam: true },
        ],
        student: ["Says this is new to them."],
      }),
    schema: null,
  },
  check: {
    settings: () =>
      checkSettings({ numbered: NUMBERED, images: [], morePages: "…" }),
    schema: checkSchema,
  },
  fix: {
    settings: () =>
      fixSettings({
        numbered: NUMBERED,
        pages: "…",
        mistakes: ["Paragraph 1 (page): …"],
      }),
    schema: fixSchema,
  },
  ask: {
    settings: () =>
      askSettings({
        language: "English",
        numbered: NUMBERED,
        pages: "…",
        passage: "The mean of 2 and 4 is 3.",
        question: "Why do we divide by 2?",
      }),
    schema: askSchema,
  },
  graph: {
    settings: () =>
      graphSettings({
        language: "English",
        boxes: [
          { ref: "B1", ...BASIC, topics: ["Statistics"] },
          { ref: "B2", ...KC, topics: ["Statistics"] },
        ],
        prerequisites: [{ from: "B1", to: "B2" }],
        groups: [{ name: "Averages", boxes: ["B2"] }],
        arrows: [{ ref: "A1", from: "B1", to: "B2", text: "is used in" }],
        otherArrows: [],
        chapters: ["…"],
      }),
    schema: graphCallSchema,
  },
  "own-start": {
    settings: () =>
      ownStartSettings({
        language: "English",
        kcs: [KC],
        question: "How do I work out an average?",
        passages: [{ ref: "M1#3", label: "Lecture 1, p. 3", text: PAGE.text }],
      }),
    schema: ownStartSchema,
  },
  "quick-questions": {
    settings: () =>
      quickQuestionsSettings({
        language: "English",
        next: [KC],
        basics: [BASIC],
      }),
    schema: quickQuestionsSchema,
  },
  tasks: {
    settings: () =>
      tasksSettings({
        language: "English",
        kcs: [KC],
        pages: "…",
        jobs: [
          {
            kind: "exercise",
            kcs: [1],
            statement: STATEMENT,
            solution: null,
            pictures: [],
            earlier: [],
            retry: null,
            noProgram: false,
          },
          {
            kind: "new",
            kcs: [1],
            model: { statement: STATEMENT, solution: null },
            earlier: ["Find the mean of 2 and 4."],
            retry: null,
            noProgram: false,
          },
        ],
      }),
    schema: tasksSchema,
  },
  solve: {
    settings: () =>
      solveSettings({
        language: "English",
        statement: STATEMENT,
        pictures: [],
        labels: ["mean"],
      }),
    schema: solveSchema,
  },
  feedback: {
    settings: () =>
      feedbackSettings({
        language: "English",
        statement: STATEMENT,
        pictures: [],
        steps: STEPS,
        solution: SOLUTION,
        labels: ["mean"],
        prerequisites: [BASIC],
        text: "1 + 5 + 6 = 12, so the mean is 4.",
        photos: [],
        earlier: null,
      }),
    schema: feedbackSchema,
  },
  help: {
    settings: () =>
      helpSettings({
        language: "English",
        statement: STATEMENT,
        pictures: [],
        steps: STEPS,
        solution: SOLUTION,
        answer: "1 + 5 + 6 = 12",
        earlier: [],
        question: null,
      }),
    schema: helpSchema,
  },
};

/** The text a call's settings send besides the instructions. */
function promptOf(settings: Settings): string {
  if (settings.prompt !== undefined) return settings.prompt;
  return (settings.messages ?? [])
    .flatMap((message) =>
      typeof message.content === "string"
        ? [message.content]
        : message.content.flatMap((part) => (part.text ? [part.text] : [])),
    )
    .join("\n\n");
}

/** Each call as its settings are today: nothing is copied. */
export function describeCalls(
  names: readonly HarnessCall[],
): CallDescription[] {
  return names.map((name) => {
    const { settings, schema, task = "tutoring" } = SETTINGS[name];
    const built = settings();
    return {
      name,
      model: modelIdFor(task),
      reasoning: built.reasoning ?? "default",
      tools: Object.keys(built.tools ?? {}),
      instructions: built.instructions ?? "",
      sections: Object.entries(PROMPT_SECTIONS[name] ?? {}).map(
        ([title, origin]) => ({ title, origin }),
      ),
      samplePrompt: promptOf(built),
      answerForm: schema ? z.toJSONSchema(schema) : null,
    };
  });
}

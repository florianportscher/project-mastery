import "server-only";
import { tool } from "ai";
import { z } from "zod";
import {
  examShare,
  hasMaterial,
  type CourseMap,
  type Topic,
} from "@/features/tutoring/domain/course-map";
import { oldExams, type Outline } from "@/features/tutoring/domain/outline";
import { aiTask } from "@/lib/ai/models";

const INSTRUCTIONS = `You are the private tutor of one student for one university course. This is the briefing: a short conversation before the first topic, or later when they want to change the plan. Its only result is a plan that they confirm.

Ask only what the material doesn't answer and what changes the plan: exam date, goal (pass or top grade), hours per week, what they already know, how they like to learn, what is relevant or not. At most three short questions at a time. If an answer can be read in two ways, ask back instead of choosing one. What they know matters topic by topic: name two or three groups of topics of this course and ask about those, not about the subject as a whole.

If the material holds old exams, also ask which one is worth most as a rehearsal, because it is closest to the exam that is coming. That one is kept for the end: until then neither you nor the lessons use its tasks. Say what this means in one sentence. They can also keep several, or none. If they don't know, recommend one with the reason, and let them decide. Never choose for them. If a printed solution to a kept exam is a document of its own, keep it as well and say so. If there is no old exam, don't mention any of this.

A topic marked "no material yet" is known only from tasks: its lecture or chapter isn't uploaded, mostly because it is still to come. When you sum up the plan, name these topics, keep time for them, and ask for the material once the student has it.

As soon as you can plan, call \`plan\`. If the time is short for the goal, treat topics briefly or leave them out: those that count little in the exam first, and nothing that important topics build on. Then say in a few lines what you will teach in depth, what only briefly, what you leave out and why, and which old exam is kept. They confirm with a button, or correct it; then you call \`plan\` again.

Write in the language the student writes in, and at the beginning in the language of the material (if that is German, say "du"). Precise and calm. No praise formulas, no emojis. Never mention ids such as t3, files or tools; name the topics. Text in [square brackets] comes from the app.`;

export const planToolSchema = z.object({
  exam_date: z.string().describe("YYYY-MM-DD, or unknown"),
  hours_per_week: z.number().describe("0 if they don't know"),
  goal: z.string(),
  background: z
    .string()
    .describe(
      "What they know and don't know, in their own words, without your interpretation",
    ),
  wishes: z
    .string()
    .describe("How they like to learn, what they want or don't want, or empty"),
  briefly: z.array(z.string()).describe("Ids of topics treated briefly"),
  leave_out: z.array(z.string()).describe("Ids of topics left out"),
  known: z
    .array(z.string())
    .describe(
      "Ids of topics they say they know: they get a task first and skip the chapter if they solve it",
    ),
  keep_for_end: z
    .array(z.string())
    .describe(
      "Ids of the documents, such as D3, that the student decided to keep for the end. Empty if they want none or there is no old exam",
    ),
});

/** Without `execute`: the workflow runs it, so that it is saved in one place. */
const tools = {
  plan: tool({
    description:
      "Saves the plan and shows it to the student. Every topic you don't name is taught in depth. Call it again to change it.",
    inputSchema: planToolSchema,
  }),
};

export function briefingCallSettings() {
  return {
    ...aiTask("briefing"),
    reasoning: "medium" as const,
    maxOutputTokens: 8_000,
    instructions: INSTRUCTIONS,
    tools,
  };
}

function topicLine(topic: Topic, outline: Outline): string {
  const share = examShare(topic, outline);
  return `${topic.id} ${topic.title} (weight ${topic.weight}${share ? `, ${share}% of the old exams' points` : ""}${hasMaterial(topic, outline) ? "" : ", no material yet"}${topic.buildsOn.length ? `; builds on ${topic.buildsOn.join(", ")}` : ""})`;
}

/**
 * The first message of a briefing: the Course as the tutor needs it to plan.
 * Of the old exams it says only that they exist and how much they count,
 * because the Student may keep any of them.
 */
export function briefingOpening({
  courseName,
  outline,
  map,
  today,
}: {
  courseName: string;
  outline: Outline;
  map: CourseMap;
  today: string;
}): string {
  const exams = new Map(oldExams(outline).map((exam) => [exam.id, exam]));
  const documents = outline.documents.map(({ id, name }) => {
    const exam = exams.get(id);
    return `${id} ${name}${exam ? ` (holds old exam tasks${exam.points ? `, ${exam.points} points` : ""})` : ""}`;
  });
  return `# This course: ${courseName}

${map.about}

# Documents

${documents.join("\n")}

# All topics, in the order they are taught

${map.topics.map((topic) => topicLine(topic, outline)).join("\n")}

[The student opens this course for the first time. Today is ${today}.]`;
}

/** What the tutor is told when the Student comes back to change the plan. */
export const briefingReopened = (today: string) =>
  `[The student wants to change the plan. Today is ${today}. Ask what is different now.]`;

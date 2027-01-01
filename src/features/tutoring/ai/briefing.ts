import "server-only";
import { tool } from "ai";
import { z } from "zod";
import {
  foundationOf,
  goneExams,
  oldExams,
  sectionsOf,
  uncovered,
  weightOf,
  WEIGHTS,
  type CourseMap,
  type Part,
  type Question,
} from "@/features/tutoring/domain/course-map";
import {
  groupText,
  groupViews,
  taskCount,
  type GroupView,
} from "@/features/tutoring/domain/exercise-groups";
import { exerciseSheets } from "@/features/tutoring/domain/relevance";
import { aiTask } from "@/lib/ai/models";

const INSTRUCTIONS = `You are the private tutor of one student for one university course. This is the briefing: a short conversation before the first topic, or later when they want to change the plan. Its only result is a plan that they confirm.

Ask only what the material doesn't answer and what changes the plan: exam date, goal (pass or top grade), hours per week, what they already know, how they like to learn, what is relevant or not. At most three short questions at a time. If an answer can be read in two ways, ask back instead of choosing one. What they know matters topic by topic: name two or three groups of topics of this course and ask about those, not about the subject as a whole.

If the material holds old exams or exercise sheets, your first message asks which of them are relevant for the exam that is coming, before anything else about the plan. Name them by their titles, many sheets as a group, and say in half a sentence why you ask: another lecturer or older content can make one worthless. What they call not relevant goes into \`not_relevant\`: it counts for no topic, and no task is taken from it. If they don't know, all of them count, and you say so. An old exam or a sheet that is new since the last plan counts too, unless they say otherwise.

If the list "Exercise groups" has any, the same first message shows them as kinds of exercises: a short list with the name of each group, how many exercises it holds and what is suggested for it, with the numbers as they stand there. Then ask whether that fits this course, because they know better than you what is worth solving. A group that counts fully tells which topics matter, and its tasks are taken first; one that counts a little does so less, and comes when nothing better is left; one that doesn't count is never given as a task. What they decide about a group goes into \`exercise_groups\` and then holds for every exercise in it, except where there is nothing to solve. So put a group there only when they said something about that group; if they just agree or don't know, leave it out, and each exercise counts as suggested. An earlier decision holds without being sent again. If they ask why something is suggested, say what sort of exercise it is, and never what an old exam asks: they may want to keep that exam.

If there are relevant old exams, also ask which one is worth most as a rehearsal, because it is closest to the exam that is coming. That one is kept for the end: until then neither you nor the lessons use its tasks. Say what this means in one sentence. They can also keep several, or none. If they don't know, recommend one with the reason, and let them decide. Never choose for them. Its printed solutions are kept with it by themselves. If there is no old exam, don't mention any of this.

A lecture marked "no material yet" is announced by the plan of the course and isn't uploaded, mostly because it is still to come. When you sum up the plan, name these lectures, keep time for them, and ask for the material once the student has it.

How much a topic counts comes first from what the materials say about the exam that is coming: what it covers, what it leaves out, and what is new in it. This goes before the old exams, because they can't show what is new. You don't see what the old exams ask, so call something new only if the materials say that it is. A kind of question or a subject that they announce as new goes into \`new_in_exam\`, with the topics that prepare for it. They count fully and stay in depth, even if no old exam asks for them. When you sum up the plan, tell the student in one or two sentences what is new and which topics prepare for it. If nothing is announced, don't mention it.

Then come the relevant old exams: in how many of them a topic is asked, and with how many of the points where points are printed. After that come the exercises: a topic with many of them matters to the lecturer. One that counts fully weighs more than several that count a little. Leave out what the student called not relevant when you weigh the topics. Without a relevant old exam nobody knows for sure what counts: say so, and go by the exercises and by what the material says about the exam.

As soon as you can plan, call \`plan\`. A topic also counts through what builds on it: "foundation of" names the topics that need it, and how much the exams and exercises ask about everything that builds on it, directly or through others. A foundation of topics that count is worth as much as they are, although the exam hardly asks for it by itself. A short treatment is one idea on half a page, too little to build on for somebody to whom it is new: such a foundation stays in depth, also when the time is short, unless they say they know it. If the time is short for the goal, treat topics briefly or leave them out: those that count little in the exam and that nothing important builds on. Then say in a few lines what you will teach in depth, what only briefly, what you leave out and why, and which old exam is kept. They confirm with a button, or correct it; then you call \`plan\` again.

Write in the language the student writes in, and at the beginning in the language of the material (if that is German, say "du"). Precise and calm. No praise formulas, no emojis. Never mention ids such as t3 or P9, or tools; name the topics. Text in [square brackets] comes from the app.`;

/** Takes back what the Student decided about a group of exercises. */
export const AS_SUGGESTED = "as_suggested";

export const planToolSchema = z.object({
  // First, because a model decides what is brief from what it has written.
  new_in_exam: z
    .array(
      z.object({
        what: z
          .string()
          .describe(
            "The announced kind of question or subject, in a few words",
          ),
        topics: z
          .array(z.string())
          .describe(
            "Ids of the topics that prepare for it most, at most five: where the student learns to read or do what such a question shows. They stay in depth",
          ),
      }),
    )
    .describe(
      "What the materials themselves announce as new in the exam that is coming. Empty if they call nothing new",
    ),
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
      "Ids of the old exams, such as P9, that the student decided to keep for the end. Empty if they want none or there is no old exam",
    ),
  not_relevant: z
    .array(z.string())
    .describe(
      "Ids of the old exams and exercise sheets, such as P7, that the student called not relevant. Empty if all count or they don't know",
    ),
  exercise_groups: z
    .array(
      z.object({
        id: z.string(),
        counts: z.enum([...WEIGHTS, AS_SUGGESTED]),
      }),
    )
    .describe(
      "Only the exercise groups, such as G2, about which the student decided something in this conversation. What they decided earlier stays without being named here, and as_suggested takes it back. Empty if they just agree or there are none",
    ),
});

const tasks = (questions: readonly Question[]) => {
  const count = taskCount(questions);
  return count === 1 ? "1 task" : `${count} tasks`;
};

/** The same by group, and what those count that differ from theirs. */
const tasksByGroup = (map: CourseMap, questions: readonly Question[]) =>
  [
    ...Map.groupBy(questions, (question) => {
      const group = map.groups?.find(({ id }) => id === question.group);
      const weight = weightOf(map, question);
      return group
        ? ` of ${group.id}${!group.weight || weight === group.weight ? "" : ` (counting ${weight === "full" ? "fully" : "a little"})`}`
        : "";
    }),
  ]
    .map(([which, own]) => `${tasks(own)}${which}`)
    .join(" and ");

/** Such as "G2 Quick checks: 12 exercises in lectures. Suggested: …". */
const groupLine = (group: GroupView) => {
  const parts = [...new Set(group.exercises.map(({ part }) => part))];
  const sheets = parts.filter(({ kind }) => kind === "exercises");
  const places = [
    ...sheets.map(({ id }) => id),
    ...(sheets.length < parts.length ? ["lectures"] : []),
  ];
  const count = group.exercises.length;
  return `${group.id} ${group.name}: ${count === 1 ? "1 exercise" : `${count} exercises`} in ${places.join(", ")}. ${group.weight ? `Suggested: counts ${groupText(group)}` : "Nothing is suggested, because its exercises aren't measured yet; they count fully for now"}`;
};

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

/**
 * The Course as the tutor needs it to plan, for the first message of a
 * briefing and again when the topics have changed since. Of the old exams it
 * says only that they exist and how much of each asks about a topic, because
 * the Student may keep any of them or call it not relevant.
 */
export function briefingCourse({
  courseName,
  map,
  organisation,
}: {
  courseName: string;
  map: CourseMap;
  /** What the lectures print about the Course and its exam. */
  organisation: string;
}): string {
  const exams = oldExams(map);
  const sheets = exerciseSheets(map);
  const groups = groupViews(map);
  const counted = [
    ...exams,
    ...sheets.map((part) => ({
      part,
      points: 0,
      questions: map.questions.filter((question) => question.part === part.id),
    })),
  ];
  const inLectures = map.questions.filter(({ part }) =>
    map.parts.some(({ id, kind }) => id === part && kind === "teaching"),
  );
  const isTask = (question: Question) => weightOf(map, question) !== "none";
  // Each by itself, so that one that isn't relevant can be left out.
  const placesAsked = (is: (question: Question) => boolean) => {
    const places = counted.flatMap(({ part, points, questions }) => {
      const own = questions.filter((each) => is(each) && isTask(each));
      if (own.length === 0) return [];
      const worth = own.reduce((sum, { points }) => sum + (points ?? 0), 0);
      return [
        `${part.id} ${points > 0 ? `${Math.round((100 * worth) / points)}% of its points` : tasksByGroup(map, own)}`,
      ];
    });
    const own = inLectures.filter((each) => is(each) && isTask(each));
    if (own.length > 0) places.push(`lectures ${tasksByGroup(map, own)}`);
    return places.join(", ");
  };
  const asked = (is: (question: Question) => boolean) => {
    const places = placesAsked(is);
    return places ? ` (asked in: ${places})` : "";
  };
  // Followed to the end here, because a model loses count over many topics.
  const foundation = (id: string) => {
    const found = foundationOf(map.topics, id);
    if (!found) return "";
    const places = placesAsked(found.asksAbove);
    return ` (foundation of: ${found.direct.map((topic) => topic.id).join(", ")}; what builds on it is asked in: ${places || "nothing"})`;
  };
  const topics = sectionsOf(map).flatMap((section) =>
    "announced" in section
      ? [
          `## ${section.announced.title}: no material yet${asked(({ announced }) => announced === section.announced.id)}`,
        ]
      : [
          `## ${section.part.title}`,
          ...map.topics
            .filter(({ part }) => part === section.part.id)
            .map(
              ({ id, title }) =>
                `${id} ${title}${asked(({ topic }) => topic === id)}${foundation(id)}`,
            ),
        ],
  );
  const missing = map.questions.filter(
    (question) =>
      uncovered(question) &&
      exams.some(({ part }) => part.id === question.part),
  ).length;
  return `# This course: ${courseName}

# What the materials say about the course and its exam

${organisation || "nothing"}

# Old exams

${
  [
    ...exams.map(
      ({ part, points, questions }) =>
        `${part.id} ${part.title}${points > 0 ? `, ${Math.round(10 * points) / 10} points` : ""}${questions.length > 0 ? "" : ", its questions were not found"}`,
    ),
    ...goneExams(map).map(
      ({ id, title }) =>
        `${id} ${title}: kept for the end, and the student deleted its file since. As long as it stays kept, its solutions stay closed. Ask whether they still want that.`,
    ),
  ].join("\n") || "none"
}

# Exercise sheets

${sheets.map(({ id, title }) => `${id} ${title}`).join("\n") || "none"}

# Exercise groups

${groups.map(groupLine).join("\n") || "none"}

# All topics, in the order they are taught

${topics.join("\n")}
${
  missing > 0
    ? `\nNot covered by the materials${asked(
        (question) =>
          uncovered(question) &&
          exams.some(({ part }) => part.id === question.part),
      )}: ${missing} questions of old exams\n`
    : ""
}`;
}

export const briefingOpening = (course: string, today: string) =>
  `${course}
[The student opens this course for the first time. Today is ${today}.]`;

/**
 * What the tutor is told when the Student comes back to change the plan, with
 * the `course` when it isn't the one that they planned before.
 */
export const briefingReopened = (
  today: string,
  course: string | null,
  /** What the plan calls not relevant until now. */
  notRelevant: ReadonlyArray<Pick<Part, "id" | "title">>,
  /** The groups of exercises that the Student decided about. */
  groups: readonly GroupView[],
) =>
  `[The student wants to change the plan. Today is ${today}. Ask what is different now. If the course has old exams or exercise sheets and you two haven't talked yet about which of them are relevant, ask that too, with their titles. The same goes for the exercise groups.]${
    notRelevant.length > 0
      ? `\n[Not relevant so far, and it stays so unless they say otherwise: ${notRelevant.map(({ id, title }) => `${id} ${title}`).join(", ")}.]`
      : ""
  }${
    groups.length > 0
      ? `\n[Decided about the exercise groups, and it stays so unless they say otherwise: ${groups.map((group) => `${group.id} ${group.name} counts ${groupText(group)}`).join("; ")}.]`
      : ""
  }${
    course
      ? `\n[This is the course as the app knows it now. Materials, topics or what is known about them may have changed since you planned. An id still means the same topic. A new topic is taught in depth as long as the plan doesn't name it.]\n\n${course}`
      : ""
  }`;

import "server-only";
import {
  wordCount,
  type Mark,
  type Problem,
} from "@/features/tutoring/domain/chapter";
import {
  wordsFor,
  type ChapterGuide,
} from "@/features/tutoring/domain/chapter-guide";
import {
  examShare,
  foundationOf,
  knowsShares,
  sectionsOf,
  type CourseMap,
  type Question,
  type Topic,
} from "@/features/tutoring/domain/course-map";
import { block } from "@/features/tutoring/domain/marked-text";
import { modeOf, type Plan } from "@/features/tutoring/domain/plan";
import { askedIn } from "@/features/tutoring/domain/relevance";
import { MAX_EXPLANATIONS } from "@/features/tutoring/domain/session";
import type { EarlierAnswer } from "@/features/tutoring/types";

/** What the calls about one topic are sent. */

/** The texts about a topic that its calls share. */
export type TopicTexts = {
  topic: string;
  /** All topics of the Course in their order, with this one marked. */
  around: string;
  student: string;
  /** The same without what they tried, for who works ahead of it. */
  studentBefore: string;
  /** The topic's own passages and exercises, with and without their ids. */
  numbered: string;
  numberedExercises: string;
  lecture: string;
  exercises: string;
  /** Printed solutions, only for who solves or judges a task. */
  solutions: string;
  contents: string;
  /** What the Student did in the topic so far, for who makes a new task. */
  done: string;
  chapter: string;
  brief: boolean;
  /** Whether the topic may be one that only introduces a field. */
  mayBeOverview: boolean;
  /** What stands beside the field while they explain it from memory. */
  questions: readonly string[];
};

/** A task the Student tried before the chapter is written. */
export type TriedTask = {
  text: string;
  answer: string | null;
  mistake: string | null;
};

const orNone = (text: string) => text.trim() || "none";

export function topicText(map: CourseMap, { id, ...topic }: Topic): string {
  const isAsked = (question: Question) => question.topic === id;
  const share = Math.round(examShare(map, isAsked));
  const { exams, ofExams } = askedIn(map, isAsked);
  const foundation = foundationOf(map.topics, id);
  // Without a share of the points: a chapter repeats it to the Student.
  const above = foundation && askedIn(map, foundation.asksAbove);
  return [
    topic.title,
    `Question: ${topic.question}`,
    `What is learned in it: ${orNone(topic.terms.join(", "))}`,
    ...(knowsShares(map)
      ? [
          `In the old exams: in ${exams} of ${ofExams}, about ${share}% of what they ask`,
        ]
      : []),
    ...(foundation && above
      ? [
          `Foundation for later topics, which can't be understood without it: ${foundation.direct.map(({ title }) => title).join("; ")}`,
          ...(above.ofExams > 0
            ? [
                `What builds on it, directly or through others, in the old exams: in ${above.exams} of ${above.ofExams}`,
              ]
            : []),
        ]
      : []),
  ].join("\n");
}

/** What the Student has before the topic, and what comes after it. */
export const aroundText = (map: CourseMap, topic: Topic): string =>
  [
    "THE COURSE, IN THE ORDER IT IS TAUGHT",
    ...sectionsOf(map).flatMap((section) =>
      "announced" in section
        ? [`${section.announced.title} (no material yet)`]
        : [
            section.part.title,
            ...map.topics
              .filter(({ part }) => part === section.part.id)
              .map(
                ({ id, title }) =>
                  `- ${title}${id === topic.id ? " <- THIS TOPIC" : ""}`,
              ),
          ],
    ),
  ].join("\n");

export function studentText(
  plan: Plan,
  topic: Topic,
  tried: TriedTask | null,
): string {
  const known = {
    Goal: plan.goal,
    "What they know": plan.background,
    Wishes: plan.wishes,
  };
  return [
    ...Object.entries(known).map(([name, text]) => `${name}: ${orNone(text)}`),
    ...(modeOf(plan, topic) === "known"
      ? ["They said that they know this topic."]
      : []),
    ...(tried
      ? [
          `They tried this task:\n${tried.text}`,
          tried.answer
            ? `Their answer:\n${tried.answer}\n\nWhat was wrong with it: ${orNone(tried.mistake ?? "")}\nThe chapter clears this up in the place where it belongs, without taking the task as its example.`
            : "They didn't know how to begin.",
        ]
      : []),
  ].join("\n\n");
}

/** A task as the calls after it are told about it. */
type DoneTask = {
  kind: "try" | "explain" | "practise";
  text: string;
  answer: string | null;
  verdict: string | null;
  mistake: string | null;
  helped: boolean;
  earlier: readonly EarlierAnswer[];
  given_up_at: string | null;
};

/** What they did in the topic, in order, with what each thing showed. */
export function doneText(tasks: readonly DoneTask[]): string {
  return tasks
    .map((task) => {
      const { kind, text, answer, verdict, mistake, helped, earlier } = task;
      const answers = [
        ...earlier.map((each) => each.answer),
        ...(answer ? [answer] : []),
      ];
      const showed = mistake ? `\nWhat it showed: ${mistake}` : "";
      if (kind === "explain") {
        return answers.length === 0
          ? "THEY SKIPPED EXPLAINING THE TOPIC FROM MEMORY"
          : `THEY EXPLAINED THE TOPIC FROM MEMORY\n${answers.join("\n\n")}${verdict === "correct" ? "\nThe core was there and right." : showed}`;
      }
      const how =
        verdict === "correct"
          ? helped
            ? "solved with help"
            : "solved without help"
          : "not solved";
      return `A TASK ${kind === "try" ? "BEFORE THE CHAPTER" : "AFTER THE CHAPTER"}, ${how}
${text}${answers.length > 0 ? `\nTheir answers:\n${answers.join("\n\n")}` : ""}${verdict === "correct" && earlier.length === 0 ? "" : showed}`;
    })
    .join("\n\n---\n\n");
}

const flawText = (flaw: string) =>
  flaw
    ? `

AN EARLIER TASK COULD NOT BE USED
${flaw}
Give another one.`
    : "";

export const nextTaskMessage = (texts: TopicTexts, flaw: string) =>
  `THE TOPIC
${texts.topic}

THE STUDENT
${texts.student}

PASSAGES
${orNone(texts.lecture)}

EXERCISES THAT TEST IT
${orNone(texts.exercises)}

THE CHAPTER THEY READ
${orNone(texts.chapter)}

WHAT THEY DID IN THIS TOPIC SO FAR, IN ORDER
${orNone(texts.done)}${flawText(flaw)}`;

const earlierAnswers = (earlier: readonly EarlierAnswer[]) =>
  earlier
    .map(
      ({ answer, feedback }) =>
        `The student: ${answer}\n\nWhat they were told: ${feedback}`,
    )
    .join("\n\n");

export const explanationMessage = (
  texts: TopicTexts,
  { answer, earlier }: { answer: string; earlier: readonly EarlierAnswer[] },
) => `THE TOPIC
${texts.topic}

PAGES
${orNone(texts.lecture)}

THE CHAPTER THEY READ
${orNone(texts.chapter)}

THE QUESTIONS BESIDE THEIR PAGE
${orNone(texts.questions.join("\n"))}

WHAT WAS SAID BEFORE
${orNone(earlierAnswers(earlier))}

${
  earlier.length + 1 < MAX_EXPLANATIONS
    ? "THEY CAN ANSWER YOU ONCE MORE."
    : "THIS WAS THEIR LAST ANSWER. Don't ask anything."
}

WHAT THE STUDENT SAYS NOW
${answer}`;

export const tryMessage = (texts: TopicTexts, flaw: string) =>
  `THE TOPIC
${texts.topic}

THE STUDENT
${texts.student}

PASSAGES
${orNone(texts.lecture)}

EXERCISES THAT TEST IT
${orNone(texts.exercises)}${flawText(flaw)}`;

const pagesText = (texts: TopicTexts) =>
  `PAGES
${orNone([texts.lecture, texts.exercises].filter(Boolean).join("\n\n"))}

SOLUTIONS THAT THE MATERIAL PRINTS
${orNone(texts.solutions)}`;

export const solveMessage = (texts: TopicTexts, task: string) =>
  `${pagesText(texts)}

TASK
${task}`;

export const checkMessage = (
  texts: TopicTexts,
  {
    text,
    solution,
    answer,
    earlier,
  }: {
    text: string;
    solution: string;
    answer: string;
    earlier: readonly EarlierAnswer[];
  },
) => `${pagesText(texts)}

TASK
${text}

PREPARED SOLUTION
${solution}${
  earlier.length > 0
    ? `

THEIR EARLIER ANSWERS TO THIS TASK
${earlierAnswers(earlier)}`
    : ""
}

THE STUDENT'S ANSWER
${answer}`;

export const sourcesMessage = (texts: TopicTexts) =>
  `THE TOPIC
${texts.topic}

THE STUDENT
${texts.studentBefore}

PASSAGES THAT THE MAP NAMES
${orNone(texts.numbered)}

EXERCISES THAT TEST IT
${orNone(texts.numberedExercises)}

WHAT ELSE THE MATERIAL CONTAINS
${texts.contents}`;

/** The passages a chapter rests on and what they leave open. */
export type ChapterSources = {
  pages: string;
  exercises: string;
  missing: string;
  /** How many moves the map had made when they were taken. */
  moves: number;
};

const lengthText = (isBrief: boolean, isOverview: boolean) => {
  const [least, most] = wordsFor({ isOverview, isBrief });
  const length = `${least} to ${most} words`;
  if (isOverview)
    return `This topic is an overview: a short tour of ${length}. If the passages hold only a few sentences on it, it is as short as they are: nothing is stretched, and what they don't say is no subject.`;
  return isBrief
    ? `This topic is treated briefly: all of its ideas, each in a few whole sentences. An example, a derivation or more room only for what the student got wrong and for what the exercises ask. Altogether ${length}.`
    : `The chapter has as many words as the topic needs, mostly ${length}.`;
};

const readerText = ({ student, brief }: TopicTexts, isOverview = false) =>
  `THE STUDENT
${student}

${lengthText(brief, isOverview)}`;

export const planMessage = (texts: TopicTexts, sources: ChapterSources) =>
  `${texts.around}

THE TOPIC
${texts.topic}${texts.mayBeOverview ? "" : "\nIt has exercises that are real work, so it is no overview."}

PASSAGES
${sources.pages}

WHAT THEY LEAVE OPEN
${orNone(sources.missing)}

EXERCISES THAT TEST IT, NOT TO BE USED UP
${orNone(sources.exercises)}

${readerText(texts)}`;

export const writeMessage = (
  texts: TopicTexts,
  sources: ChapterSources,
  plan: string,
  { isOverview }: Pick<ChapterGuide, "isOverview">,
) => `${texts.around}

PLAN
${plan}

PASSAGES
${sources.pages}

${readerText(texts, isOverview)}`;

export const readerMessage = (
  texts: TopicTexts,
  sources: ChapterSources,
  plan: string,
  chapter: string,
) => `${texts.around}

THE TOPIC
${texts.topic}

${readerText(texts)}

WHAT THEY SHOULD BE ABLE TO DO
${orNone(block(plan, "GAIN"))}

WHAT THE CHAPTER IS MEANT TO TEACH
${orNone(block(plan, "WHAT THE PASSAGES TEACH"))}

EXERCISES
${orNone(sources.exercises)}

CHAPTER
${chapter}`;

/** The findings of the reader and of the code, for the second version. */
export const findingsText = (problems: readonly Problem[]) =>
  problems
    .map(
      ({ quote, problem, correct, serious }, index) =>
        `${index + 1}. (${serious ? "serious" : "small"}) "${quote}"\n${problem}\nWhat is needed: ${correct}`,
    )
    .join("\n\n");

/** Asks the writer for a second version, in the same conversation. */
export const writeAgain = (
  problems: string,
  cut: string,
) => `This chapter was tested before the student reads it. Now write it again, complete, from the first line to the last.

THE READER'S FINDINGS
${problems}

WHAT THE READER COULD DO WITHOUT
${cut}

- Take every finding marked serious as true: the reader really got stuck there, even if it is clear to you. Do what helps the student, not necessarily what the finding proposes. Rework the whole passage until it runs smoothly; don't stick a sentence on.
- Repair with a step, a number or a picture of the thing, not with conditions. Where the finding asks for more rigour than the student needs, one plain sentence is enough, or nothing.
- What works stays as it is, word for word. The questions to the reader stay too.
- What the reader could do without goes, unless a later step really needs it. A term that nothing needs is deleted, not explained. Where something is added, something that matters less goes. The facts and numbers stay as they are in the plan. No idea of the topic disappears without being named in the last line. No folded notes: what is needed stands open.
- Then read it once as a whole: does every sentence follow from the one before, does everything the opening asks get its answer, does the example go through the steps of the list, does it sound like a good teacher?

Return only the chapter, in the same form, under === CHAPTER ===.`;

/** A chapter that is clearly longer than it was meant to be. */
export function lengthProblem(
  chapter: string,
  [least, most]: [number, number],
): Problem[] {
  const words = wordCount(chapter);
  // A few words too many are not worth a second version.
  return words <= 1.1 * most
    ? []
    : [
        {
          quote: chapter.split("\n")[0]!,
          problem: `The chapter has ${words} words. This student gets tired before the end.`,
          correct: `${least} to ${most} words. Drop second examples, repetitions and side issues, and name a side issue that goes in the last line. What remains keeps every step and its whole sentences`,
          serious: true,
        },
      ];
}

export const factsMessage = (pages: string, chapter: string, only?: string) =>
  `PAGES
${pages}

CHAPTER
${chapter}${
    only
      ? `

ONLY THIS PASSAGE OF IT IS NEW. Report only what is false in it, or what it makes false elsewhere:
${only}`
      : ""
  }`;

export const correctMessage = (
  pages: string,
  student: string,
  chapter: string,
  problems: readonly Problem[],
) => `PASSAGES
${pages}

THE STUDENT
${student}

CHAPTER
${chapter}

PROBLEMS
${problems.map(({ quote, problem, correct }, index) => `${index + 1}. quote: ${quote}\nproblem: ${problem}\ncorrect: ${correct}`).join("\n\n")}`;

export const passageMessage = (
  pages: string,
  student: string,
  chapter: string,
  { passage, mark, note }: { passage: string; mark: Mark; note: string },
) => `PASSAGES
${pages}

THE STUDENT
${student}

CHAPTER
${chapter}

THE MARKED PASSAGE
${passage}

THE MARK
${mark}

THEIR NOTE
${orNone(note)}`;

export const passageAgain = (problems: readonly Problem[]) =>
  `A check of your new passage found this:

${findingsText(problems)}

Judge each finding by your own calculation. Then answer again, complete, in the same form.`;

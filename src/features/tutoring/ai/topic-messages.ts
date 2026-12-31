import "server-only";
import {
  wordCount,
  type Mark,
  type Problem,
} from "@/features/tutoring/domain/chapter";
import {
  examShare,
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
  /** The topic's own passages, with and without their ids. */
  numbered: string;
  lecture: string;
  exercises: string;
  /** Printed solutions, only for who solves or judges a task. */
  solutions: string;
  contents: string;
  /** What the Student did in the topic so far, for who makes a new task. */
  done: string;
  chapter: string;
  brief: boolean;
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
  return [
    topic.title,
    `Question: ${topic.question}`,
    `What is learned in it: ${orNone(topic.terms.join(", "))}`,
    ...(knowsShares(map)
      ? [
          `In the old exams: in ${exams} of ${ofExams}, about ${share}% of what they ask`,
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
            ? `Their answer:\n${tried.answer}\n\nWhat was wrong with it: ${orNone(tried.mistake ?? "")}\nThe chapter clears this up without taking the task as its example.`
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
${texts.student}

PASSAGES THAT THE MAP NAMES
${orNone(texts.numbered)}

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

const readerText = ({ student, brief }: TopicTexts) =>
  `THE STUDENT
${student}${brief ? "\n\nThis topic is only treated briefly: one idea, one part, 250 to 400 words, no derivation." : ""}`;

export const caseMessage = (texts: TopicTexts, sources: ChapterSources) =>
  `THE TOPIC
${texts.topic}

PASSAGES
${sources.pages}

EXERCISES THAT TEST IT, NOT TO BE USED UP
${orNone(sources.exercises)}

${readerText(texts)}`;

/** Of the three cases that were tried only the chosen one goes on. */
const chosenCase = (text: string) =>
  ["WRONG THOUGHT", "RULE IN FULL", "CASE"]
    .map((name) => `=== ${name} ===\n${block(text, name)}`)
    .join("\n");

export const planMessage = (
  texts: TopicTexts,
  sources: ChapterSources,
  idea: string,
) => `${texts.around}

THE TOPIC
${texts.topic}

THE CASE OF THE CHAPTER
${chosenCase(idea)}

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
  idea: string,
  plan: string,
) => `PLAN
${chosenCase(idea)}
${plan}

PASSAGES
${sources.pages}

${readerText(texts)}`;

export const readerMessage = (
  texts: TopicTexts,
  sources: ChapterSources,
  idea: string,
  plan: string,
  chapter: string,
) => `${readerText(texts)}

THE WRONG THOUGHT
${orNone(block(idea, "WRONG THOUGHT"))}

WHAT THEY SHOULD BE ABLE TO DO
${block(plan, "GAIN")}
${texts.topic}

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
) => `A reader has tested this chapter as the student. Now write it again, complete, from the first line to the last.

THE READER'S FINDINGS
${problems}

WHAT THE READER COULD DO WITHOUT
${cut}

- Take every finding marked serious as true: the reader really got stuck there, even if it is clear to you. Do what helps the student, not necessarily what the finding proposes. Rework the whole passage until it runs smoothly; don't stick a sentence on.
- Repair with a step, a number or a picture of the thing, not with conditions. Where the finding asks for more rigour than the student needs, one plain sentence is enough, or nothing.
- What works stays as it is, word for word. The questions to the reader stay too.
- What the reader could do without goes, unless a later step really needs it. A term that nothing needs is deleted, not explained. Where something is added, something that matters less goes. The facts and numbers of the case stay as they are in the plan. The chapter ends up at no more than about 1000 words, in whole sentences. No folded notes: what is needed stands open, the rest is left out.
- Then read it once as a whole: does every sentence follow from the one before, does everything the opening asks get its answer, does the example go through the steps of the list?

Return only the chapter, in the same form, under === CHAPTER ===.`;

/** The most words of a chapter before it has to be cut. */
const mostWords = (brief: boolean) => (brief ? 480 : 1_150);

/** A chapter that this Student would not read to its end. */
export function lengthProblem(chapter: string, brief: boolean): Problem[] {
  const words = wordCount(chapter);
  return words <= mostWords(brief)
    ? []
    : [
        {
          quote: chapter.split("\n")[0]!,
          problem: `The chapter has ${words} words. This student gets tired before the end.`,
          correct: `about ${brief ? 350 : 1_000} words. Drop whole side issues, second examples and repetitions. What remains keeps every step and its whole sentences`,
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

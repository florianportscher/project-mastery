import "server-only";
import { Output } from "ai";
import type { FileTopic } from "@/features/tutoring/domain/file-parts";
import {
  cutTopicsSchema,
  foundPartsSchema,
  gradeExercisesSchema,
  groupExercisesSchema,
  joinPartsSchema,
  listTasksSchema,
  matchSolutionsSchema,
  placeQuestionsSchema,
} from "@/features/tutoring/domain/preparation-calls";
import { aiTask } from "@/lib/ai/models";

/**
 * The calls of a preparation (docs/rebuild.md). Each answers with the numbers
 * of passages, topics or questions, never with what they say: code can check
 * a number, and it is short. Tried on real and invented courses before.
 */

const PARTS_INSTRUCTIONS = `You find the parts of one file of a university course. A file can hold a single lecture, or everything a course has: many lectures or chapters, exercise sheets, old exams and solutions, one after the other. You get a line for each passage: its number, its page, its kind and how it begins.

A part is what a lecturer would hand out or teach as one piece: one lecture, one chapter of a script, one exercise sheet, one exam, the solutions of one exam or one sheet. Sections inside a lecture or a chapter are not parts, and neither are the tasks of a sheet or an exam.

- Signs of a new part: a title page, a new number of a lecture, a chapter, a sheet or an exam, another date, page numbers that start again, a change from teaching to tasks or to solutions.
- What the file prints about its structure helps, such as a table of contents.
- Solutions right after their own task, inside a sheet or a chapter, stay in that part. Solutions collected in one place are a part of their own.
- A script, a book or a set of slides for a whole term has one part for each of its chapters, weeks or lectures, also when they follow each other without a title page. Its title page and contents go with the first one.
- A file that holds one lecture, one sheet or one exam is one part.

A title says what this part is about, so that a student can tell it from the other parts of the course. When its title page prints only the name of the course, take the number and the subject from what follows, such as the agenda, the headings or the footer.

Write titles in the language of the file. The first part starts at the first passage.`;

/** Finds the lectures, sheets and exams in one Material. */
export const findPartsCallSettings = () => ({
  ...aiTask("find_parts"),
  reasoning: "low" as const,
  maxOutputTokens: 8_000,
  instructions: PARTS_INSTRUCTIONS,
  output: Output.object({ schema: foundPartsSchema }),
});

const TOPICS_INSTRUCTIONS = `You divide one material of a university course into topics, for a private tutor who teaches one topic in one session. You get its passages, each with a number in brackets, its page and its kind. You answer with the numbers: the tutor reads the passages themselves, so never retell them.

A topic is one question that a student learns to answer in one session of about 40 minutes. It holds two or three ideas that build on each other, together with their reasons, formulas, examples, special cases, limits and the exercises about them, also when each of these has a page of its own.

- Start from the structure the material prints: an agenda, goals, a table of contents, numbered headings. Its parts are topics when they fit a session. A part that is too large becomes several topics, and small ones that answer the same question become one.
- Where nothing is printed, a new topic starts where a new question starts, not where a new page or heading starts.
- An idea that is only mentioned, a motivation, a history or an outlook joins the topic it leads to. Many pages of it are still one topic.
- A summary, a recap or a self-test belongs to the topic it repeats. One that repeats several topics is set aside.
- Topics stand in the order of the material.
- The question of a topic can be answered from its own passages alone, and the answer takes in all that they teach. Passages that show what there is ask "What is there, and how does one tell it apart?", and not how well it works, when they don't say so.
- A sheet of exercises, an exam or a document of solutions has no topics, also when it explains something in between.

Every passage stands in exactly one topic, or in "aside" with the reason. Set aside only what holds nothing to learn about the subject.

Write in the language of the material.`;

/** What the call is sent after the passages when the Student wants a change. */
export function changeText(
  { topics, wish }: { topics: readonly FileTopic[]; wish: string },
  portion: { from: number; to: number },
): string {
  const lines = topics.flatMap(({ title, question, terms, places }) => {
    const own = places.filter(
      ({ from }) => from >= portion.from && from <= portion.to,
    );
    const numbers = own.map(({ from, to }) =>
      from === to ? `[${from}]` : `[${from}]-[${to}]`,
    );
    return own.length > 0
      ? [`${title}: ${question} (${terms.join(", ")}) ${numbers.join(", ")}`]
      : [];
  });
  return `TOPICS SO FAR\n${lines.map((line, index) => `${index + 1}. ${line}`).join("\n")}\n\nWHAT THE STUDENT WANTS CHANGED\n${wish}\n\nChange the topics so far in this way and leave everything else as it is: a topic that the student doesn't mean keeps its title, its question, its terms and its passages word for word. What the student wants counts more than the rules above.`;
}

/** Divides a lecture or a chapter into topics. */
export const cutTopicsCallSettings = () => ({
  ...aiTask("cut_topics"),
  reasoning: "medium" as const,
  maxOutputTokens: 12_000,
  instructions: TOPICS_INSTRUCTIONS,
  output: Output.object({ schema: cutTopicsSchema }),
});

const TASKS_INSTRUCTIONS = `You list the tasks of one material of a university course for a private tutor, who later looks up the ones that fit a topic. You get its passages, each with a number in brackets, its page and its kind.

List every question that a student is asked to answer, also the questions of a self-test, in the order they stand. A question is the smallest part that has a label or points of its own. The options of a multiple-choice question are not questions. Steps inside a solution are not questions, and a document that holds only solutions has no tasks.

Never write down a result or a solution, also when one is printed next to the question. Write in the language of the material.`;

/** Lists the questions of an exam, a sheet or the exercises of a lecture. */
export const listTasksCallSettings = () => ({
  ...aiTask("list_tasks"),
  reasoning: "low" as const,
  maxOutputTokens: 14_000,
  instructions: TASKS_INSTRUCTIONS,
  output: Output.object({ schema: listTasksSchema }),
});

const JOIN_INSTRUCTIONS = `You put the materials of one university course in the order in which a student learns them. You get for each material its number, what it prints about its place and the plan of the course, and its topics.

- What the materials print decides: numbers, dates, "builds on", "next time", the plan of the course. Copies of the same plan can hold reading errors, so go by what most of them say.
- Where nothing is printed, a material comes after the ones whose topics it needs. Materials of the same file mostly follow each other as they stand in it.
- A material that teaches the same as another stands right after it.
- Of a material whose file was deleted only the topics are left. Often a newer file teaches them again: name every such pair of topics as the same.
- The numbers of the files and the order in which you get them mean nothing.

Then go through the topics one by one and find what each builds on. Ask what a student has to be able to do or calculate already to follow this topic and solve its tasks, and which earlier topic teaches exactly that. Say what it is and what the later topic does with it, then name the topic that teaches it. In parentheses after a topic stand some of the terms that are learned in it. They help you to find a link and prove none: the same word can mean something else in another topic, and a later topic often calculates with a quantity of an earlier one without naming it.

- Where you can't name one that the later topic really works with, there is no link. An introduction, a history or an overview only mentions things and teaches none of them, so nothing builds on it. Neither does a topic build on one that is only related or comes earlier.
- When several topics teach it, take the one that teaches it in the form the later topic works with, mostly the last one before it.
- Name only the direct ones: what one of them builds on itself is known through it.
- Most topics have one or two, and some have none.

Write in the language of the materials.`;

/**
 * Puts the lectures in order and finds what is taught twice or announced, and
 * which topics build on which. On 58 topics it took up to 10,200 tokens.
 */
export const joinPartsCallSettings = () => ({
  ...aiTask("join_parts"),
  reasoning: "medium" as const,
  maxOutputTokens: 20_000,
  instructions: JOIN_INSTRUCTIONS,
  output: Output.object({ schema: joinPartsSchema }),
});

const PLACE_INSTRUCTIONS = `You say which topic of a course each question of an old exam, an exercise sheet or the self-test of a lecture tests. You get the topics with their terms, the parts of the course that are announced and have no material yet, then the exam, sheet or self-test, then its questions with numbers. For each question name the one topic that a student has to have learned to answer it: the most specific one, not an overview that only mentions the subject. A question about an announced part belongs there, also when an overview at the start of the course touches the subject. If neither a topic nor an announced part teaches it, answer null and never the nearest one. Every question appears once.`;

/** Finds the topic of each question of one exam or sheet. */
export const placeQuestionsCallSettings = () => ({
  ...aiTask("place_questions"),
  reasoning: "low" as const,
  maxOutputTokens: 8_000,
  instructions: PLACE_INSTRUCTIONS,
  output: Output.object({ schema: placeQuestionsSchema }),
});

const GROUP_INSTRUCTIONS = `You sort the exercises of a university course for a private tutor, who shows the groups to the student. The student then decides for each group as a whole whether it is worth solving before the exam. You get the groups so far and the exercises, one line each under the sheet or the lecture they stand in.

Sort them into groups that a student of this course would recognise, by where they stand and what sort they are, such as the exercise sheets, the self-tests at the end of a lecture, the quick checks on the slides. What holds nothing to solve, such as collecting ideas or an open discussion, and what is real work with a pen don't share a group. Two to four groups are mostly enough, and one when all are of the same sort. Name a group in the words the course itself prints, in its language, by its sort and never by what a single exercise asks. The name doesn't judge how useful the group is.

When there are groups so far, use them, and add another one only for a sort of exercise that fits none of them.`;

/** Finds the groups of the exercises. */
export const groupExercisesCallSettings = () => ({
  ...aiTask("group_exercises"),
  reasoning: "low" as const,
  maxOutputTokens: 8_000,
  instructions: GROUP_INSTRUCTIONS,
  output: Output.object({ schema: groupExercisesSchema }),
});

const GRADE_INSTRUCTIONS = `You grade the exercises of a university course for a private tutor, who wants to know which of them are worth solving before the exam. You get the exercises, one line each under the sheet or the lecture they stand in, and some of what the old exams ask.

For every exercise first estimate how many minutes a student who has learned the topic writes on it. Several short questions under one label stay short questions: take the longest of them, not their sum. Then say what the exercise counts:
- full: real work with a pen, about five minutes or more, in steps that build on each other: calculating by hand, deriving, applying a method to given data, solving or arguing a case, a complete written answer.
- little: one thought, answered in a sentence or two or in one step, such as a quick check, a quiz or a question of a self-test. The exam may have small questions like it, but it is no practice for its larger tasks. Also a long one of a kind that this exam can't ask, such as a program to hand in when the exam is written on paper.
- none: there is nothing to solve, because no answer to it could be wrong: collecting ideas, naming one's own associations or experiences, an open discussion, a question that only leads to the next slide.

Where an exercise stands decides nothing: a calculation by hand on a slide counts full, and a short question on a sheet counts little. Only when the old exams hold nothing but short questions, such as multiple choice, a short question like theirs counts full. Without an old exam go by the work alone.`;

/** Finds what each exercise is worth. */
export const gradeExercisesCallSettings = () => ({
  ...aiTask("grade_exercises"),
  reasoning: "low" as const,
  maxOutputTokens: 10_000,
  instructions: GRADE_INSTRUCTIONS,
  output: Output.object({ schema: gradeExercisesSchema }),
});

const SOLUTIONS_INSTRUCTIONS = `You connect printed solutions with the questions they solve. You get the questions of the exercise sheets and old exams of a course, each with a number, and then the passages of one document with solutions.

List every solution in the order it stands, one entry for each question it answers. First find out which sheet or exam the document belongs to: by its title, its date, and whether the numbers and the subjects of its tasks fit. Then connect by the label and check that the solution really answers what the question asks. A solution whose sheet or exam is not in the list gets null, also when a similar question stands in another one. A wrong connection is worse than none.`;

/** Finds the questions that a document of solutions answers. */
export const matchSolutionsCallSettings = () => ({
  ...aiTask("match_solutions"),
  reasoning: "low" as const,
  maxOutputTokens: 8_000,
  instructions: SOLUTIONS_INSTRUCTIONS,
  output: Output.object({ schema: matchSolutionsSchema }),
});

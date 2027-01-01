import { TUTORING_TASK_TEXTS } from "@/features/tutoring/domain/task-texts";
import type { StepText } from "@/lib/run-story";

/** The words of a topic's story, for steps of now and of earlier versions. */

export type Part = "first" | "chapter" | "passage" | "explain" | "new";
export const PARTS: Record<Part, string> = {
  first: "The first task",
  chapter: "The chapter",
  passage: "Marked passages",
  explain: "Explaining from memory",
  new: "New tasks",
};

/** Steps of earlier versions, which older runs still hold. */
const RETIRED: Partial<Record<string, StepText>> = {
  chapter_case: {
    title: "Find a case for the chapter",
    does: "Looked for a small situation in which the obvious answer is wrong, so that the chapter starts with a real question.",
    gets: "The topic, the passages, exercises, and the student's mistake if there was one.",
    gives: "One case and the wrong thought it corrects.",
    then: "The plan of the chapter was built on it.",
  },
};

/**
 * What the calls around it did while there was a `chapter_case`: the chapter
 * was built on one case, and its facts were always checked.
 */
export const WITH_CASE: Partial<Record<string, StepText>> = {
  chapter_sources: {
    title: "Choose the passages for the chapter",
    does: "Picked the passages of the materials the chapter would rest on, and could search and open pages for it.",
    gets: "The topic, the student with what they had tried, the topic's passages with its exercises among them, and a list of everything else in the materials.",
    gives: "The passages and pictures to use.",
    then: "Later calls saw only these passages. Stored in course_files next to the chapter.",
  },
  chapter_plan: {
    title: "Plan the chapter",
    does: "Worked out everything the chapter says and calculated every number with Python, before any of it was written as text.",
    gets: "The case, the topic, the passages and the student.",
    gives: "A plan with all steps, numbers and rules.",
    then: "The next call wrote the chapter from it.",
  },
  chapter_write: {
    title: "Write the chapter",
    does: "Turned the plan into an explanation for this student. It wrote a second version only if the reading as the student found a serious problem.",
    gets: "The plan, the passages and the student. For the second version also the first one and what was hard to follow.",
    gives: "The chapter as text with formulas, questions and drawings.",
    then: "One call read it as the student, another checked its facts.",
  },
  chapter_reader: {
    title: "Read the chapter as the student",
    does: "Tried to solve an exercise with nothing but the chapter, and said where this student would get stuck.",
    gets: "The chapter, the student, the wrong thought to correct and exercises.",
    gives: "The places that are hard to follow.",
    then: "If one of them was serious, the chapter was written again.",
  },
  chapter_facts: {
    title: "Check the chapter's facts",
    does: "Looked for false statements: calculated every number again and compared every rule with the pages.",
    gets: "The chapter and the passages it rests on.",
    gives: "The sentences it held to be false, with the reason.",
    then: "They went to the call that corrects. What stayed in doubt was marked in the chapter.",
  },
};

/** The choice of the passages, by when it was made. */
export const SOURCES: Partial<Record<Part, Partial<StepText>>> = {
  first: {
    does: "Picks the passages of the materials the chapter will rest on, and can search and open pages for it. It works ahead, while the student gets and tries the first task, so that they wait less if they need a chapter.",
    gets: "The topic, the student without what they tried, the passages of the topic, the exercises that test it, and a list of everything else in the materials.",
    then: "Kept for the chapter. If the materials or the plan have changed by then, the chapter's own turn chooses again.",
  },
  chapter: {
    does: "Picks the passages of the materials the chapter will rest on, and can search and open pages for it. It ran in the chapter's own turn, after the first task, so the student waited for it.",
    gets: "The topic, the student, the passages of the topic, the exercises that test it, and a list of everything else in the materials.",
    then: "Later calls see only these passages. Stored in course_files next to the chapter.",
  },
};

/** What a task of the tutoring is for, also one that the app no longer has. */
export function tutoringTaskText(task: string): StepText | null {
  const texts: Partial<Record<string, StepText>> = TUTORING_TASK_TEXTS;
  return texts[task] ?? RETIRED[task] ?? null;
}

export const unknownText = (task: string): StepText => ({
  title: task.charAt(0).toUpperCase() + task.slice(1).replaceAll("_", " "),
  does: "A step of another version of the app, which this one can't explain. Open its calls to read what it did.",
  gets: "See its calls.",
  gives: "See its calls.",
  then: "Not known.",
});

/** The steps that no model does. */
export const OWN_TEXTS: Record<string, StepText & { by: "code" | "student" }> =
  {
    "@answer": {
      by: "student",
      title: "The student solves it",
      does: "The student works on the task and hands in an answer. They can also skip the first task, or give up a later one.",
      gets: "The task, with the figures it needs. Never the prepared solution.",
      gives: "An answer.",
      then: "Another call checks it. A new task stays open after a wrong answer.",
    },
    "@save": {
      by: "code",
      title: "Save the chapter",
      does: "Puts the repairs in, leaves out a drawing that can't be shown, and marks what a check of its facts still doubts, if there was one.",
      gets: "The last version of the chapter.",
      gives: "The chapter as the student reads it.",
      then: "Stored in course_files, under chapters/.",
    },
    "@read": {
      by: "student",
      title: "The student reads it",
      does: "The student reads. They can ask the tutor something, or mark a passage as unclear, wrong or too long.",
      gets: "The chapter.",
      gives: "Nothing that a model sees.",
      then: "They go on when they like: they explain the topic, or ask for a new task.",
    },
    "@mark": {
      by: "student",
      title: "The student marks a passage",
      does: "The student marks a passage of the chapter as unclear, wrong or too long, with a note if they like.",
      gets: "The chapter.",
      gives: "The passage, the mark and the note.",
      then: "A call rewrites the passage or defends it.",
    },
    "@explain": {
      by: "student",
      title: "The student explains it",
      does: "The student closes the chapter and explains the topic in their own words, by typing or speaking. The tutor asks back at most twice.",
      gets: "The question of the topic, a few questions beside the field so that no part is forgotten, and what the tutor asked back.",
      gives: "An explanation.",
      then: "Another call judges it. The student can also skip it.",
    },
  };

/** What goes on from each step to the one after it. */
export const OUT: Record<string, string> = {
  try_task: "a task",
  next_task: "a new task",
  solve: "the task, once it is solved",
  "@answer": "the answer",
  check_answer: "the verdict and the mistake",
  chapter_sources: "the chosen passages",
  chapter_case: "the case",
  chapter_plan: "the plan",
  chapter_write: "the chapter",
  chapter_reader: "the chapter, written again if needed",
  chapter_facts: "what is false, if anything",
  chapter_correct: "the repairs",
  "passage-chapter_facts": "the passage, once it is checked",
  "@save": "the chapter",
  "@read": "when they are ready",
  "@mark": "the passage and the note",
  chapter_passage: "a new passage, or why it stays",
  "@explain": "the explanation",
  check_explanation: "what was false or missing",
};

/** What leads from the first task to the chapter without a check. */
export const SKIPPED = "they skipped the task";

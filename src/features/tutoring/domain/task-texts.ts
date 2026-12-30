import { MOST_SECTIONS } from "@/features/tutoring/domain/course-map";
import {
  MOST_TOPICS,
  PAGES_PER_PORTION,
} from "@/features/tutoring/domain/outline";
import type { AiTask } from "@/lib/ai/models";
import type { StepText } from "@/lib/run-story";

/**
 * What each kind of AI call of the tutoring is for, as the developer view
 * explains it. Change a text here together with its prompt or its step.
 */
export const TUTORING_TASK_TEXTS: Record<
  Exclude<AiTask, "ingest">,
  StepText
> = {
  outline: {
    title: "List what the materials hold",
    does: `Reads the text of up to ${PAGES_PER_PORTION} pages of one material. It lists every section with the ideas in it, every task with its questions, and every fact about the exam. It also sorts each section into lecture, solution or information.`,
    gets: "The text of the pages as the app read them after the upload, with page number, kind and heading. Not the pictures of the pages.",
    gives: "Sections, tasks and facts about the exam.",
    then: "Our code makes one list of all answers. Each answer is also kept in course_files, so a later preparation asks only about new pages.",
  },
  map_part: {
    title: "Make topics, part by part",
    does: "Turns the sections of one lecture, or of a part of a long script, into topics that take 30 to 45 minutes each.",
    gets: `Only the sections of the kind lecture, each with its title and ideas. It gets no information sections, such as an agenda, and no tasks or solutions. It is also told the most topics it may make: at most ${MOST_TOPICS} for the course, shared out by how much each part holds.`,
    gives:
      "Draft topics, named a1, a2, … for the first part and b1, b2, … for the second. Each has a question, what the student can do afterwards, and its sections.",
    then: "The drafts go on to the call that joins them. They are kept in course_files only until the preparation is done.",
  },
  map_join: {
    title: "Join the drafts to one course",
    does: "Merges drafts that teach the same, puts all topics in the order to learn them and gives each a weight for the exam.",
    gets: "One line for each draft, with its title, question, ability and number of sections, plus the facts about the exam. Not the sections themselves.",
    gives:
      "A short text about the course, and the topics in order: which drafts are in each, its weight and what it builds on. A merged topic gets a new text.",
    then: "Our code checks the merges before anything uses them.",
  },
  map_tasks: {
    title: "Find the topic of each task",
    does: "Says for every question of the exercises and old exams which topic it tests, and for every printed solution which topic it helps with.",
    gets: "All topics with what the student can do afterwards, and some of the tasks and solutions.",
    gives:
      "One main topic for each question, and up to two others it needs. If no topic fits, it says what is missing.",
    then: "Our code puts the questions under their topics. Questions without one go on to the next step.",
  },
  map_gaps: {
    title: "Fill the gaps",
    does: "Finds a place for sections that no topic took, and makes new topics for questions that no topic answers, mostly because their lecture isn't uploaded yet. What it passes over is asked for once more. Without gaps there is no call.",
    gets: "The whole map, the sections and questions without a place, and the other questions of the same tasks.",
    gives: "Places in existing topics, new texts for those, and new topics.",
    then: "Our code adds them to the map. New topics come at its end.",
  },
  briefing: {
    title: "Plan the course with the student",
    does: "Writes the tutor's next message while the student plans the course.",
    gets: "The topics, the facts about the exam and the conversation so far.",
    gives:
      "A message and, once it knows enough, a plan it saves through a tool.",
    then: "The student sees the message and confirms the plan, which is stored as plan.json in course_files.",
  },
  try_task: {
    title: "Choose the first task",
    does: "Picks an exercise from the materials, or makes one up, that shows whether the student needs the chapter on this topic.",
    gets: "The topic, what is known about the student, passages of the materials, exercises that test the topic, and a picture of each of their pages that holds a figure.",
    gives: "One task, where it comes from, and the figures to show with it.",
    then: "Another call solves it before the student sees it. It is stored in tasks.",
  },
  solve: {
    title: "Solve the task first",
    does: "Solves a task before the student sees it, calculating with Python.",
    gets: "The task and the pages about it, with pictures of the pages whose figures the task or a printed solution depends on.",
    gives: "A full solution, or what is wrong with the task.",
    then: "Stored with the task in tasks. The check of the student's answer compares with it.",
  },
  check_answer: {
    title: "Check the answer",
    does: "Judges the student's answer step by step and writes the feedback without giving the solution away.",
    gets: "The task, the pages about it, the prepared solution, the answer, and the same page pictures as the solving call.",
    gives: "Correct, wrong or unclear, the mistake, and the feedback.",
    then: "Stored with the task. A right answer finishes the topic, otherwise the chapter is written from the mistake.",
  },
  chapter_sources: {
    title: "Choose the passages for the chapter",
    does: "Picks the passages of the materials the chapter will rest on, and can search and open pages for it.",
    gets: "The topic, the student, the passages the map names, and a list of everything else in the materials.",
    gives: "The passages and pictures to use.",
    then: "Later calls see only these passages. Stored in course_files next to the chapter.",
  },
  chapter_case: {
    title: "Find a case for the chapter",
    does: "Looks for a small situation in which the obvious answer is wrong, so that the chapter starts with a real question.",
    gets: "The topic, the passages, exercises, and the student's mistake if there is one.",
    gives: "One case and the wrong thought it corrects.",
    then: "The plan of the chapter is built on it.",
  },
  chapter_plan: {
    title: "Plan the chapter",
    does: "Works out everything the chapter says and calculates every number with Python, before any of it is written as text.",
    gets: "The case, the topic, the passages and the student.",
    gives: "A plan with all steps, numbers and rules.",
    then: "The next call writes the chapter from it.",
  },
  chapter_write: {
    title: "Write the chapter",
    does: "Turns the plan into an explanation for this student. It writes a second version only if the reading as the student finds a serious problem.",
    gets: "The plan, the passages and the student. For the second version also the first one and what was hard to follow.",
    gives: "The chapter as text with formulas, questions and drawings.",
    then: "One call reads it as the student, another checks its facts.",
  },
  chapter_reader: {
    title: "Read the chapter as the student",
    does: "Tries to solve an exercise with nothing but the chapter, and says where this student would get stuck.",
    gets: "The chapter, the student, the wrong thought to correct and exercises.",
    gives: "The places that are hard to follow.",
    then: "If one of them is serious, the chapter is written again.",
  },
  chapter_facts: {
    title: "Check the chapter's facts",
    does: "Looks for false statements: calculates every number again and compares every rule with the pages.",
    gets: "The chapter and the passages it rests on.",
    gives: "The sentences it holds to be false, with the reason.",
    then: "They go to the call that corrects. What stays in doubt is marked in the chapter.",
  },
  chapter_correct: {
    title: "Correct the chapter",
    does: "Judges the reported problems and repairs the passages where they are right.",
    gets: "The chapter, the passages and the reported problems.",
    gives: "For each problem a repair, or why there is none.",
    then: "Our code puts the repairs into the chapter, which is stored in course_files.",
  },
  chapter_passage: {
    title: "Answer a marked passage",
    does: "Rewrites a passage the student marked as unclear, wrong or too long, or says why it stays.",
    gets: "The chapter, the passages it rests on, the mark and the student's note.",
    gives: "A better passage, or the reason to keep it.",
    then: "Our code puts it into the stored chapter.",
  },
};

/** The steps of a preparation that our own code does. */
export const PREPARATION_CODE_TEXTS = {
  number: {
    title: "Make one list",
    does: "Puts the answers one after another, in the order the blocks of pages come in, and numbers every section (S1, S2, …) and every task (T1, T2, …). A section that runs over the border of two blocks becomes one.",
    gets: "The lists of all blocks of pages.",
    gives: "One list of the whole course.",
    then: "Stored as outline.json in course_files. From here on no step sees the pages, only this list.",
  },
  check: {
    title: "Check the merges",
    does: `Undoes a merge that can't be one topic: one with more than ${MOST_SECTIONS} sections, or an introduction together with a later look back. It puts back drafts that the answer forgot, moves every topic behind those it builds on, and numbers them t1, t2, …`,
    gets: "The drafts with their sections, and the order from the join.",
    gives: "The topics with their final numbers.",
    then: "The next steps add the tasks to these topics.",
  },
  save: {
    title: "Weigh and save",
    does: "Sets the weights by the old exams, if they print points: a topic with at least an average share becomes high, and any exam question makes it at least medium.",
    gets: "The topics with their tasks, and the points of the old exams.",
    gives: "The finished map of the course.",
    then: "Stored as toc.md in course_files, which the topic list, the briefing and the chapters read. An earlier plan and its chapters are deleted.",
  },
} satisfies Record<string, StepText>;

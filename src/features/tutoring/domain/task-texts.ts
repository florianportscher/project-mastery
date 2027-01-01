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
  find_parts: {
    title: "Find the parts of each file",
    does: "Finds where each lecture, exercise sheet, old exam and document of solutions starts, so that it makes no difference how the student cut the course into files.",
    gets: "One file: for each passage its number, its page, its kind and the first words, with the headings inside it.",
    gives: "The parts of the file: title, kind and first passage.",
    then: "Our code cuts the file there. It takes only titles that are printed, and cuts a very long part at its headings.",
  },
  cut_topics: {
    title: "Divide each lecture into topics",
    does: "Turns one lecture or chapter into topics that a student learns in one sitting, by pointing to the passages of each.",
    gets: "The whole text of the lecture, in numbered passages. Not the pictures of the pages.",
    gives:
      "Topics with a title, a question, the terms and their passages, what belongs to no topic and why, and what the lecture prints about the plan of the course.",
    then: "Our code checks it. The answer is kept in course_files, so a later preparation asks only about new files.",
  },
  list_tasks: {
    title: "List the questions",
    does: "Lists every question of an exam, an exercise sheet or the exercises in a lecture, with the points printed for it.",
    gets: "The text of the exam or sheet without its printed solutions, or only the exercises of a lecture.",
    gives: "Each task with its questions, their points and what each one asks.",
    then: "Our code spreads the points of a task over its questions and adds the solutions printed right after it. The answer is kept in course_files.",
  },
  join_parts: {
    title: "Put the lectures in order",
    does: "Says in which order a student learns the lectures, which topics two of them teach twice, which lectures a printed plan announces that aren't uploaded, and which earlier topics each topic builds on.",
    gets: "The title of each lecture, what it prints about its place in the course, and its topics with their terms, one line each.",
    gives:
      "The order, pairs of equal topics, announced lectures, and up to three topics that each one directly needs, each with the term, method or formula it uses from there.",
    then: "Our code numbers the topics t1, t2, … and joins equal ones. It drops a needed topic that is taught later, or without a word on what is used from it. A single lecture without a printed plan needs no call.",
  },
  place_questions: {
    title: "Find the topic of each question",
    does: "Says for every question of one exam or sheet which topic teaches what it asks.",
    gets: "All topics with their terms, the announced lectures, and the exam or sheet itself.",
    gives: "One topic for each question, or none.",
    then: "How much a topic counts in the exam is calculated from this. A question without a topic counts as not covered by the materials: it makes no new topic.",
  },
  group_exercises: {
    title: "Sort the exercises into groups",
    does: "Sorts all exercises of the sheets and lectures into a few groups that the student knows, such as the quick checks on the slides.",
    gets: "One line for each exercise that has no group yet, up to 100 at a time, and the groups so far. Nothing of an old exam, because the student reads the names.",
    gives: "The names of new groups, and the group of each exercise.",
    then: "The student sees the groups in the briefing and says what they should count. An exercise keeps its group in later updates, so that this holds. A sheet that prints an exam the student keeps for the end is left out until it is open. At most eight groups hold exercises: one of a group too many joins the group of the nearest one.",
  },
  grade_exercises: {
    title: "Grade the exercises",
    does: "Says what each exercise of the sheets and lectures counts: fully, a little, or not at all because there is nothing to solve.",
    gets: "One line for each exercise, up to 100 at a time, and up to 60 questions of the old exams to compare with. Not the pages, and no exam that the student keeps for the end or called not relevant.",
    gives:
      "For each exercise the minutes it takes and what it counts, no text.",
    then: "What most exercises of a group count is suggested to the student in the briefing, and they can change it. Our code counts with it in the topic list and puts the best exercises first when a task is chosen. After an update only new exercises are graded, or all of them when an old exam is new. Without a usable answer they count as before, and the next update asks again.",
  },
  match_solutions: {
    title: "Find the question of each solution",
    does: "Says which question each printed solution of a document of solutions solves, also when the question stands in another file.",
    gets: "All questions of the course, and the document with the solutions.",
    gives: "One question for each solution, or none.",
    then: "While the student keeps an old exam for the end, its solutions stay closed with it.",
  },
  briefing: {
    title: "Plan the course with the student",
    does: "Writes the tutor's next message while the student plans the course.",
    gets: "The topics by lecture, what the lectures print about the exam, and the conversation so far.",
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
    gets: "The task, the pages about it, the prepared solution, the answer with the earlier ones to the same task, and the same page pictures as the solving call.",
    gives: "Correct, wrong or unclear, the mistake, and the feedback.",
    then: "Stored with the task. A right answer finishes the topic, unless the student had help. After any other answer to the first task the chapter is written from the mistake; a later task stays open, and they can try again.",
  },
  chapter_sources: {
    title: "Choose the passages for the chapter",
    does: "Picks the passages of the materials the chapter will rest on, and can search and open pages for it. It works while the student tries the first task, so that they wait less for the chapter.",
    gets: "The topic, the student without what they tried, the passages of the topic, the exercises that test it, and a list of everything else in the materials.",
    gives: "The passages and pictures to use.",
    then: "Later calls see only these passages. The choice is stored in course_files next to the chapter, and made again when the materials or the plan have changed since.",
  },
  chapter_plan: {
    title: "Plan the chapter",
    does: "Decides whether the topic only introduces a field (an overview) or is a full one. Lists what the passages teach, puts the whole topic in order and works out every part as notes, calculating every number with Python. What the student got wrong gets its place in the part it belongs to.",
    gets: "The course with the topic's place in it, the topic, the passages, exercises, and the student with their mistake if there is one.",
    gives:
      "The opening, the parts with their facts, examples and figures, steps and an exam-like task where the exercises ask for them, what is left out, with its page, and two to four questions to explain the topic along.",
    then: "The next call writes the chapter from it. Our code allows no overview for a topic with an exercise that counts fully or that an old exam asks about. The questions are stored next to the chapter and stand beside the field when the student explains it.",
  },
  chapter_write: {
    title: "Write the chapter",
    does: "Turns the plan into an explanation for this student. It writes a second version only if the reading as the student finds a serious problem, a formula or drawing doesn't work, or the chapter is clearly too long.",
    gets: "The course with the topic's place in it, the plan, the passages and the student with the length. For the second version also the first one and what was hard to follow.",
    gives: "The chapter as text with formulas, questions and drawings.",
    then: "Another call reads it as the student. Our code adds a missing header to a table.",
  },
  chapter_reader: {
    title: "Read the chapter as the student",
    does: "Says what the topic is about and solves an exercise with nothing but the chapter. Then it checks whether every idea of the plan is explained or named as left out, whether the text hangs together, and where this student would get stuck.",
    gets: "The course with the topic's place in it, the chapter, the student, what the plan says it should teach, and exercises.",
    gives: "The places that are hard to follow.",
    then: "If one of them is serious, the chapter is written again. Small ones, and what the student could do without, go to the call that corrects. An overview and a topic that is treated briefly have no reader.",
  },
  chapter_facts: {
    title: "Check the chapter's facts",
    does: "Switched off until a better model can do it: this one finds few of its own errors. On the page Models and prompts it can be switched on. It looks for false statements: calculates every number again and compares every rule with the pages.",
    gets: "The chapter and the passages it rests on.",
    gives: "The sentences it holds to be false, with the reason.",
    then: "They go to the call that corrects. What stays in doubt is marked in the chapter.",
  },
  chapter_correct: {
    title: "Correct the chapter",
    does: "Judges the reported problems and repairs the passages where they are right. It runs when the reader found only small things, when our code found something that can't be shown, such as a broken formula, or when the check of the facts is switched on and found something.",
    gets: "The chapter, the passages and the reported problems.",
    gives: "For each problem a repair, or why there is none.",
    then: "Our code puts the repairs into the chapter, unless they break a formula, a question or a drawing, and stores it in course_files.",
  },
  chapter_passage: {
    title: "Answer a marked passage",
    does: "Rewrites a passage the student marked as unclear, wrong or too long, or says why it stays.",
    gets: "The chapter, the passages it rests on, the mark and the student's note.",
    gives: "A better passage, or the reason to keep it.",
    then: "Our code puts it into the stored chapter.",
  },
  answer_question: {
    title: "Answer a question",
    does: "Answers what the student asks on a topic's page. It can search and open the materials and calculate with Python.",
    gets: "The topic, the student, its passages and exercises, the chapter, the task with its state, a list of everything in the materials, and the conversation so far. While the task is open, neither its solution nor any printed one.",
    gives: "A reply with links to the pages it rests on.",
    then: "Stored in the topic's conversation in sessions. When something it was sent has changed, the next question starts a new conversation for the model, with the earlier messages as text.",
  },
  check_explanation: {
    title: "Listen to the explanation",
    does: "Judges what the student explains from memory after the chapter, and asks back about a false belief or the biggest gap, at most twice.",
    gets: "The topic, its passages, the chapter, the questions beside the student's field, what was said before, and what the student says now.",
    gives:
      "For each of these questions the student's words that answer it, then complete, false or gap, what is false or missing, and what the student reads.",
    then: "Stored with the explanation in tasks. What was false or missing goes to the call that chooses the next task. A complete explanation finishes an overview. Otherwise it never finishes or blocks the topic.",
  },
  next_task: {
    title: "Choose a new task",
    does: "Picks an exercise from the materials, or makes one up, that asks for something the chapter and earlier tasks didn't, and shows whether the student has what was missing.",
    gets: "The topic, the student, its passages and exercises with their figures, the chapter, and everything the student did in the topic so far.",
    gives:
      "What the chapter and earlier tasks asked for, one task and what is new in it, what solving it shows, where it comes from, and the figures to show with it.",
    then: "Another call solves it before the student sees it. Solving it without help finishes the topic.",
  },
};

/** The steps of a preparation that our own code does. */
export const PREPARATION_CODE_TEXTS = {
  check: {
    title: "Check every passage",
    does: "Makes sure that no passage is lost or taken twice. One that the answer forgot goes to the topic before it. A term that isn't printed there is dropped, and an answer that makes a topic of every page is asked for again.",
    gets: "The answers, and the passages they point to.",
    gives: "Topics in which each passage of the lecture stands exactly once.",
    then: "Passages that belong to no topic, such as dates and title pages, stay in the map with the reason.",
  },
  save: {
    title: "Connect and save",
    does: "Puts the questions with their topics and solutions into one map.",
    gets: "The ordered topics, the topic of each question and the question of each solution.",
    gives: "The finished map of the course.",
    then: "Stored as map.json in course_files, which the topic list, the briefing and the chapters read. An earlier plan and its chapters are deleted.",
  },
} satisfies Record<string, StepText>;

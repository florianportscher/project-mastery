import type {
  HarnessCall,
  HarnessPart,
} from "@/features/dev-inspector/domain/tutoring-system";
import type { BoxId } from "@/features/dev-inspector/domain/tutoring-system";
import { CALL_TIMEOUT_MS } from "@/lib/ai/call-timeout";
import { AI_MAX_RETRIES } from "@/lib/ai/models";

/**
 * The Harness view of How tutoring works: the route every model call
 * takes, one row per call, and the data. Plain words checked against the
 * code; the fingerprint check names the parts whose code changed.
 */

/** A part of the Harness view, as its heading and the fingerprint name it. */
export const HARNESS_PARTS: Record<HarnessPart, { title: string }> = {
  route: { title: "The route of a call" },
  brief: { title: "The Brief's call" },
};

/** One stage of the route a call takes, in order. */
type Stage = { title: string; line: string };

const SECONDS = CALL_TIMEOUT_MS / 1000;

export const ROUTE: Stage[] = [
  {
    title: "Started",
    line: "A page action starts the call while the Student waits, or a workflow step starts it in the background.",
  },
  {
    title: "Daily limit",
    line: "Before the call, code sums the Student's spend since 00:00 UTC; at the Daily limit the call is not made and the step reports it its own way. Feedback alone goes past the limit, since the answer is already handed in.",
  },
  {
    title: "Pace",
    line: "With AI_RPM set, calls in the background wait their turn, so the free credit's rate limit is not met; most leave some calls of each minute free for a Student who waits. Calls a Student waits for start at once.",
  },
  {
    title: "Model",
    line: `Code asks for a task, never a model: tutoring calls run the tutoring task's model, the Brief the brief task's, through AI Gateway, or straight to Gemini when local development points a task at it. The AI SDK retries a failed call up to ${AI_MAX_RETRIES} times.`,
  },
  {
    title: "Time limit",
    line: `A tutoring call ends after ${SECONDS} seconds as failed, and its usage is estimated from what was sent. The Brief has a time limit per step of its own.`,
  },
  {
    title: "Rate limit and quota",
    line: "After the Gateway's per-minute limit, a workflow step runs again after the wait it names, and the Brief waits and asks again. A provider's used-up daily quota counts like the Daily limit.",
  },
  {
    title: "Answer form",
    line: "Structured answers are checked against their schema; every field must be required, or the provider refuses the call before the model runs. An answer that doesn't fit fails the call.",
  },
  {
    title: "Usage",
    line: "Every call adds a row to ai_usage with its tokens and its cost from the price table; a model without a price can't be called. A stopped or timed-out call is recorded as estimated.",
  },
  {
    title: "Trace",
    line: "When tracing is set up, Langfuse gets the call's input and output with the Student's id, the call's name and the app's commit.",
  },
];

/** What a call is started by, gets and gives back, and what code does then. */
export type CallRoute = {
  /** The box whose panel shows its prompt; null for the Brief's call. */
  box: BoxId | null;
  startedBy: string;
  gets: string;
  cantSee: string;
  returns: string;
  then: string;
};

export const CALL_ROUTES: Record<HarnessCall, CallRoute> = {
  "own-start": {
    box: "own",
    startedBy:
      "The Student's question or photo of an exercise on the plan page.",
    gets: "Every KC of the Course by name, and the question with the passages a search found, or the photos.",
    cantSee:
      "Levels, results, chapters, the Brief, excluded Materials and Reserved exams.",
    returns: "A reply, or the exercise as text, and the numbers of its KCs.",
    then: "A reply is shown, not stored. An exercise becomes a task of kind own with its KCs, its photos are deleted and the preparation starts.",
  },
  "quick-questions": {
    box: "quick",
    startedBy: "The preparation run, when the next step needs quick questions.",
    gets: "The next KCs and the Prerequisites they build on, by name and description.",
    cantSee: "The Materials, earlier results and the Brief.",
    returns:
      "Questions, each with one right and some wrong choices and its KCs.",
    then: "Code drops questions without text or wrong choices, puts the right choice at a random place and stores each as a task of kind quick.",
  },
  chapter: {
    box: "chapter",
    startedBy:
      "The chapter workflow, which the preparation starts when the next step needs a chapter, or Shorter and More detail on the chapter page.",
    gets: "The KCs to teach, the pages about them, the Exercises that test them and what is known about the Student: the quick questions or rating, their question and the Brief's notes.",
    cantSee:
      "Task answers, levels, the graph, excluded Materials and Reserved exams.",
    returns: "The chapter as free text, streamed.",
    then: "Code stores the text while it is written, then starts the check.",
  },
  check: {
    box: "chapter",
    startedBy: "The chapter workflow, once the text is written.",
    gets: "The chapter with numbered paragraphs, the pages it links as images and the other pages as text.",
    cantSee:
      "The Student, the Exercises and the instructions the chapter was written with.",
    returns:
      "Every claim that could be wrong, with how it comes out worked out and a verdict.",
    then: "Code adds what is broken in the form; with nothing found the chapter is checked, otherwise the mistakes go to the fix and are not stored.",
  },
  fix: {
    box: "chapter",
    startedBy: "The chapter workflow, when the check or code found mistakes.",
    gets: "The chapter with numbered paragraphs, the pages as text and the mistakes.",
    cantSee: "The page images and the Student.",
    returns: "The whole new text of each paragraph that changes.",
    then: "Code swaps only those paragraphs, keeps the text before for Undo, and runs the fix again when the chapter changed meanwhile.",
  },
  ask: {
    box: "ask",
    startedBy:
      "The Student's question on the chapter page, or a settled answer with a wrong verdict, in the background.",
    gets: "The chapter with numbered paragraphs, the pages as text, the marked passage and the question, or the mistakes as the question.",
    cantSee: "Levels, other answers and the Exercises.",
    returns: "A reply of a few sentences and the paragraphs that change.",
    then: "Code swaps those paragraphs, stores the question, the reply and the text before, and runs again when the chapter changed meanwhile.",
  },
  graph: {
    box: "graph",
    startedBy: "Compare on the graph page.",
    gets: "The boxes with their names, descriptions and Topics, the Prerequisites between them, the new or changed groups and arrows, the other arrows and the chapters.",
    cantSee: "Levels, results and the Materials' pages.",
    returns:
      "The new arrows that are wrong, with why, and missing connections.",
    then: "Code keeps only what names a box or arrow it sent, drops missing connections already drawn and stores the comparison with the graph.",
  },
  tasks: {
    box: "tasks",
    startedBy:
      "The tasks workflow, which the preparation starts when the next step needs tasks.",
    gets: "The groups of KCs, the pages they come from, each group's Exercise or the model for a new task, the earlier tasks on the same KCs, and the reason a draft was refused.",
    cantSee: "The Student's answers, levels and the Brief.",
    returns:
      "Each task's statement, its solution in steps with their KCs, a small program for the numbers and the final results.",
    then: "Code runs the program for every number, has each task without a printed solution solved, drafts again when something differs, and stores the tasks.",
  },
  solve: {
    box: "tasks",
    startedBy:
      "The tasks workflow, for each task whose solution isn't printed.",
    gets: "The statement, what its pictures show and the labels of the final results.",
    cantSee: "The draft's solution, its steps and its KCs.",
    returns:
      "Its working, a program, what the statement lacks and the final results.",
    then: "Code compares the final results with the draft's; when they differ or something is missing, the task is drafted again with the reason.",
  },
  feedback: {
    box: "task",
    startedBy: "The Student handing in an answer or its correction.",
    gets: "The task, what its pictures show, the solution in steps, the final results' labels, the Prerequisites, the Student's text or photos, and the answer before the correction.",
    cantSee: "Levels, other tasks and the chapter.",
    returns:
      "What it read from the photos, the flaws of each step with why, the Student's final results and the Prerequisites used.",
    then: "Code judges each step from its flaws, compares the final results, stores the judgement and one verdict per KC.",
  },
  help: {
    box: "task",
    startedBy: "Give me a hint or a side question on the task page.",
    gets: "The task, what its pictures show, the solution in steps, what the Student has written and the help before.",
    cantSee: "Levels, other tasks and the chapter.",
    returns: "A reply and the steps it helps with.",
    then: "Code stores the help with the answer; the steps it helps with count as With help.",
  },
  "brief-reply": {
    box: null,
    startedBy: "The Student's message in the Brief.",
    gets: "The whole conversation, the stored answers and notes, the Materials' names, the exams the build found, the Topics, the admin texts and today's date.",
    cantSee: "The Materials' pages, the KCs, chapters, sessions and results.",
    returns:
      "A reply streamed to the Student, and tool calls that store the answers.",
    then: "Code runs each tool against the database and returns its message to the model, records the usage, and stores the reply only while it answers the latest message.",
  },
};

import {
  CHAPTER_SIZE,
  MAX_ASK_RUNS,
  MAX_CHECK_IMAGES,
  MAX_FIX_RUNS,
  MOST_MISSING,
} from "@/features/chapters";
import {
  COMES_ALONG_DAYS,
  GOAL_SHARE,
  KCS_PER_CHAPTER_TASK,
  KCS_PER_TASK,
  KEPT_GAPS,
  OLD_EXAMS_FOR_3,
  OTHERS_FOR_2,
  TASKS_PER_SESSION,
  kcStates,
  type KcState,
  type Verdict,
} from "@/features/plan";
import { CHAPTER_TASKS, EARLIER_TASKS, NEED_TRIES } from "@/features/session";
import {
  EARLIER_TASKS_SEEN,
  MOST_PHOTOS,
  MOST_QUESTIONS,
  MOST_ROUNDS,
  MOST_TASKS,
  MOST_WRONG,
  PHOTO_DAYS,
  WRONG_IN_A_ROW,
} from "@/features/tasks";
import type {
  Box,
  BoxId,
} from "@/features/dev-inspector/domain/tutoring-system";
import { addDays, daysBetween } from "@/lib/time-zone";

/**
 * The boxes of How tutoring works, in plain words checked against the
 * code, with every number taken from the constant the code uses.
 */

const LEVEL_NAMES: Record<KcState["level"], string> = {
  new: "New",
  with_help: "With help",
  alone: "Alone",
  kept: "Kept",
};

const VERDICT_NAMES: Record<Verdict, string> = {
  right: "right",
  slip: "slip",
  with_help: "with help",
  wrong: "wrong",
  open: "open",
  untestable: "untestable",
};

/** Results on days counted from 1, and the exam some days after the last. */
type LevelExample = { results: Array<[number, Verdict]>; examIn?: number };

const LEVEL_EXAMPLES: LevelExample[] = [
  { results: [[1, "right"]] },
  { results: [[1, "slip"]] },
  { results: [[1, "with_help"]] },
  { results: [[1, "wrong"]] },
  { results: [[1, "open"]] },
  {
    results: [
      [1, "right"],
      [1, "right"],
    ],
  },
  {
    results: [
      [1, "right"],
      [2, "right"],
    ],
  },
  {
    results: [
      [1, "right"],
      [2, "right"],
      [5, "right"],
    ],
  },
  {
    results: [
      [1, "right"],
      [2, "right"],
    ],
    examIn: 4,
  },
  {
    results: [
      [1, "right"],
      [2, "right"],
      [3, "wrong"],
    ],
  },
  {
    results: [
      [1, "right"],
      [2, "wrong"],
    ],
  },
  {
    results: [
      [1, "right"],
      [2, "with_help"],
      [3, "right"],
    ],
  },
];

const FIRST_DAY = "2026-01-01";

/** The levels table, made by running `kcStates` on the examples. */
export function levelTable(): NonNullable<Box["table"]> {
  const rows = LEVEL_EXAMPLES.map(({ results, examIn }) => {
    const day = (n: number) => addDays(FIRST_DAY, n - 1);
    const last = day(results.at(-1)![0]);
    const state = kcStates(
      results.map(([n, verdict]) => ({
        kcId: "kc",
        verdict,
        day: day(n),
        disputed: false,
      })),
      examIn === undefined ? null : addDays(last, examIn),
    ).get("kc")!;
    const said = results
      .map(([n, verdict]) => `day ${n} ${VERDICT_NAMES[verdict]}`)
      .join(", ");
    const days = state.due === null ? null : daysBetween(last, state.due);
    return [
      examIn === undefined ? said : `${said}, exam ${examIn} days later`,
      LEVEL_NAMES[state.level],
      days === null
        ? "—"
        : days <= 0
          ? "due now"
          : days === 1
            ? "next day"
            : `after ${days} days`,
      state.followUp === "short"
        ? "a short question"
        : state.followUp === "again"
          ? "the KC again"
          : "—",
    ];
  });
  return {
    head: ["Results", "Level", "Comes back", "Next session brings"],
    rows,
  };
}

export const BOXES: Record<BoxId, Box> = {
  plan: {
    title: "Plan",
    by: "code",
    line: "Code gives every KC a Priority from the map and the Brief, orders the KCs and draws the goal's line.",
    plain: [
      "Every KC gets a Priority from 1 to 3, counted from the Exercises that test it. The plan lists the highest Priority first, each KC with its missing Prerequisites before it.",
      "The plan is calculated on every read and never stored. The session takes its next KCs from it.",
      "Every call reaches the Materials and Exercises through one reader, which leaves out the Materials the Brief excludes and the Reserved exams no Mock exam has used yet.",
    ],
    rules: [
      `Priority 3: at least ${OLD_EXAMS_FOR_3} old-exam Exercises test it, or the Brief stresses its Topic. Priority 2: one old-exam Exercise, or at least ${OTHERS_FOR_2} other Exercises. Else 1.`,
      'Exam "almost the same as the old ones": other Exercises no longer lift a KC to 2, when there are old exams. "Only a rough guide": old-exam Exercises count like all others. "Don\'t know" counts as similar.',
      'A KC that a KC with a higher Priority needs gets that Priority, with the reason "Needed for …".',
      "The Brief leaves a KC out when its Topic is excluded or all its Materials are. The plan lists it apart, and Exercises in excluded Materials don't count.",
      "Order: the highest Priority first, missing Prerequisites before; among equals more old-exam Exercises, then more other Exercises, then map order.",
      `The goal's line lies after the goal's share of the KCs that old exams test and their Prerequisites, or of all KCs without old exams. Without a share in the Brief it takes ${GOAL_SHARE.pass}% to pass, ${GOAL_SHARE.good_grade}% for a good grade and ${GOAL_SHARE.master_everything}% to master everything, and says it is a guess.`,
      "A KC counts as learned once it is Alone or Kept.",
    ],
    failures: ["Without KCs the plan is empty; it makes no model call."],
    stored: [
      "Nothing: Priority, the order and the goal's line are calculated from the map, the Brief and the results on every read.",
    ],
    differences: [],
    calls: [],
  },
  own: {
    title: "Own question or photo",
    by: "ai",
    line: "The Student starts from something of their own: a question gets a reply from the Materials, a photo of an exercise becomes a task.",
    plain: [
      "On the plan page the Student types a question or sends a photo of an exercise. One call answers the question from the passages a search finds, or reads the exercise from the photo, and names the KCs it is about.",
      "After a reply the Student can ask for a chapter about it. A read exercise becomes a task of the open session, which opens once its steps are prepared.",
    ],
    rules: [
      "The search leaves out excluded Materials and Reserved exams, like the reader.",
      "A chapter about the question: if every KC it names already has a chapter, the first of these opens and Asking gets the question there. Otherwise the open session ends, its KCs and dates staying in the plan, and a new session starts with a chapter about the KCs without one, written for the question.",
      "The photos of an exercise are deleted once it is read; the task keeps the text.",
      "Sending an exercise starts the preparation again, even after a failure.",
    ],
    failures: [
      "The call fails: the page says the question could not be answered, or that no exercise could be read.",
      "The Daily limit is reached: the page says so, and nothing is stored.",
      "The exercise is about no KC: the page says so, and no task is stored.",
      "A chapter is asked for, but the reply named no KC: the page says the Materials hold nothing to write a chapter on.",
    ],
    stored: [
      "Nothing for a reply. A chapter about it stores a new session with the question, and the chapter.",
      "tasks and task_kcs: the exercise as read, as a task of kind own, with its KCs.",
    ],
    differences: [],
    calls: ["own-start"],
  },
  next: {
    title: "Next step",
    by: "code",
    line: "Code works out the session's next step from what is stored on every page view, and ends the session when nothing is left.",
    plain: [
      "A session goes: quick questions, the tasks from earlier days, the chapter, its tasks, the end. On a later day the tasks due by then come first, and an own exercise comes before everything.",
      "Start on the plan page opens a session or goes on in the open one. Continue always lands on the next step: where the Student stands is never stored.",
      "The closing page shows what the Student can do alone now, what comes back as a short question and what comes back after a mistake, and asks for a rating.",
    ],
    rules: [
      "On the session's first day the quick questions come before the tasks from earlier days; on a later day those tasks come first.",
      `Tasks from earlier days: at most ${EARLIER_TASKS} a day, counting those settled today; short questions first, then what is due, mixed (see Levels and dates).`,
      "A KC judged today, or one the session's chapter teaches, waits for another day.",
      `The chapter stays the step until the Student presses on to its tasks or begins one. Its tasks follow until every KC of it has a verdict other than open: at most ${CHAPTER_TASKS}, each of up to ${KCS_PER_CHAPTER_TASK} KCs that belong together. What doesn't fit comes back the day after the chapter was read.`,
      "Who can do the next KCs gets one task instead of a chapter. Right: new quick questions follow for the KCs after them. Not right: a chapter follows.",
      "Pressing on from the chapter stores the day it was read: Continue then opens its next task.",
      "When nothing is left the session ends: its photos are deleted, the next session opens, and its quick questions and first tasks are prepared for the next day.",
      "A step that waits for something shows Preparing; when its preparation failed, the page offers Try again (see Preparing ahead).",
    ],
    failures: [
      "The preparation of what the step waits for failed: the page offers Try again.",
    ],
    stored: [
      "sessions: the day it started, its chapter and the day that was read, the self-rating instead of quick questions, when it finished, and the Student's rating with a note.",
      "Where the Student stands is not stored: it follows from the tasks, answers and results.",
    ],
    differences: [
      `The design brings at most ${EARLIER_TASKS} tasks from earlier days a session; the code counts those settled the same day, so a second session that day brings fewer.`,
    ],
    calls: [],
  },
  prepare: {
    title: "Preparing ahead",
    by: "code",
    below: "next",
    line: "Code prepares what the next steps lack: quick questions, the chapter, the tasks.",
    plain: [
      "Each page view of the session works out what the next steps need and, if something is missing, starts one preparation run for the Course.",
      "The run fills one need after another, what the Student waits for first, until nothing is missing. It only fills gaps, so a run with nothing to do makes no call.",
    ],
    rules: [
      "One run per Course at a time: the database lets one of two at once through.",
      `Each need is tried ${NEED_TRIES} times. Still missing, the run fails on it when the step waits for it, and the page offers Try again; otherwise it ends as done, and the need is tried again when the Student gets there.`,
      "A failed preparation starts again on Try again, when a new session starts or when the Student sends an exercise.",
      "The run writes the quick questions itself; the chapter and the tasks run as workflows of their own (see Chapter and Tasks prepared).",
    ],
    failures: [
      "The workflow can't start: the preparation is stored as failed, and the page offers Try again.",
    ],
    stored: [
      "session_preparations: one row per Course with its status, the need being prepared and how far it is.",
    ],
    differences: [],
    calls: [],
  },
  quick: {
    title: "Quick questions",
    by: "ai",
    line: "Before a chapter, one call writes multiple-choice questions about the next KCs; code checks the choice and sets how much the chapter holds.",
    plain: [
      `A call writes up to ${MOST_QUESTIONS} questions about the next KCs and the Prerequisites they build on. The Student answers on the task page, or says instead "This is new to me", "I have seen this before" or "I can do this".`,
      "There is no feedback and no level moves: the answers only decide how much the chapter holds, or that a task comes instead.",
    ],
    rules: [
      `The next KCs: the first KC of the plan without a chapter, then those that share a Topic, an Exercise or a Prerequisite with it, at most ${CHAPTER_SIZE.part}. The basics are their direct Prerequisites.`,
      `Each question has one right choice and up to ${MOST_WRONG} wrong ones. Code puts the right one at a random place, and the page adds "I don't know", which counts as wrong.`,
      "Questions without text or without wrong choices are dropped; with none left, writing them failed.",
      `A wrong answer about a basic: the chapter takes the missing basics first, at most ${CHAPTER_SIZE.missing} KCs. Nothing right: up to ${CHAPTER_SIZE["nothing-special"]} KCs. Some right: up to ${CHAPTER_SIZE.part}. All right: no chapter, one task instead.`,
      "A rating replaces the answers: new to me counts as nothing right, seen it as some right, I can do this as all right.",
    ],
    failures: [
      "The call fails or meets the Daily limit: nothing is stored, and the preparation tries again (see Preparing ahead).",
    ],
    stored: [
      "tasks: each question as a task of kind quick, with its choices and the right one; task_kcs: the KCs it asks about.",
      "answers: the choice, empty for I don't know; sessions: the rating instead.",
    ],
    differences: [
      "The design also skips the questions when earlier results already say enough. The code always asks them before a chapter, unless the Student rates themselves.",
    ],
    calls: ["quick-questions"],
  },
  chapter: {
    title: "Chapter",
    by: "ai",
    line: "The AI writes a chapter for the step's KCs, checks it once and fixes what the check found.",
    plain: [
      "One call writes the chapter from the KCs, the pages of the Materials about them, the Exercises that test them and what is known about the Student.",
      "The Student reads it while it is written. Then a second call checks every claim that could be wrong against the pages, and a third corrects the paragraphs with mistakes.",
      "The Student can ask for the whole chapter again, shorter or in more detail.",
    ],
    rules: [
      "The text is stored while it is written, so the page shows it growing.",
      `The check sees the pages the chapter links as images, at most ${MAX_CHECK_IMAGES}; the other pages go as text.`,
      "Code adds what is broken in the form: a fold that isn't closed or has no bold question before it, a formula KaTeX can't read, a link or picture that doesn't exist, a drawing outside its code block, the label \"Answer\" in a chapter that isn't English.",
      "When neither the check nor code finds anything, the chapter is checked without a fix.",
      "The fix returns whole paragraphs, and code swaps only those. The text before stays, for the marks of what changed and for Undo.",
      `When the chapter changed during the fix, the fix runs again on the new version, at most ${MAX_FIX_RUNS} times in all.`,
      "Shorter or in more detail: the chapter call writes it again from the earlier version, which stays for Undo, and the check and fix follow.",
      "What is known about the Student: how they rated themselves or answered the quick questions, the question they asked, and the Brief's notes.",
      "The Materials come through the one reader, without excluded Materials and Reserved exams.",
    ],
    failures: [
      "The chapter call times out, answers nothing or meets the Daily limit: the chapter fails, and the page offers Try again.",
      "The check or the fix fails: the chapter stays readable as unchecked.",
      "The workflow can't start: the chapter fails.",
    ],
    stored: [
      "chapters: the text, the text before it, the version and the status (writing, checking, checked, unchecked, failed).",
      "chapter_kcs: the KCs the chapter teaches, in order.",
      "The check's mistakes are not stored; they only go to the fix.",
    ],
    differences: [
      `The design has one fix and no further round. The code runs the fix again, up to ${MAX_FIX_RUNS} times, when the chapter changed while it ran.`,
    ],
    calls: ["chapter", "check", "fix"],
  },
  ask: {
    title: "Asking and improving",
    by: "ai",
    line: "The Student asks about the chapter or a marked passage; one call replies and may rewrite the paragraphs that were unclear.",
    plain: [
      "The Student asks about the chapter, or marks a passage and asks about it or wants it shorter or in more detail. One call replies in a few sentences and returns the new text of each paragraph that has to change, often none.",
      "After a wrong verdict in a task, the same call improves the passage of that KC in the background, with the mistake as the question.",
      "Undo brings back the text before the last change.",
    ],
    rules: [
      "Code numbers the paragraphs for the call and swaps only those it returns; the rest stays word for word.",
      "Only the last change is kept: its new sentences are marked, and the text before stays for Undo.",
      `When the chapter changed while the call ran, the call runs again on the new version, at most ${MAX_ASK_RUNS} times.`,
      "A changed passage is not checked again.",
      "Shorter or in more detail with nothing marked writes the whole chapter again, with its check (see Chapter).",
      "A chapter can be asked about once its text is written.",
      `After an answer, one call per chapter with all its wrong KCs. After ${WRONG_IN_A_ROW} wrong in a row on a KC with no Prerequisite below Alone, the question asks to explain it in another way.`,
    ],
    failures: [
      "The call fails: the page says it did not work, and the chapter stays as it was.",
      "The Daily limit is reached: the page says so.",
    ],
    stored: [
      "chapters: the last question and its reply, and when the text changed, the new text, the text before it and a new version.",
    ],
    differences: [
      `After ${WRONG_IN_A_ROW} wrong in a row with a Prerequisite below Alone, the design brings that Prerequisite first. The code only leaves out the new explanation then; nothing brings the Prerequisite forward.`,
    ],
    calls: ["ask"],
  },
  graph: {
    title: "Graph",
    by: "ai",
    line: "The Student docks the chapter's KCs into one graph per Course; one call compares the new part with the map and the chapters.",
    plain: [
      "Once a chapter is written, its KCs lie beside the graph as loose boxes. The Student puts them into groups and draws arrows, each with what it means.",
      "Compare sends only what is new or changed since the last comparison. The call names arrows that contradict the map or a chapter, and important connections that are missing.",
      "The graph is offered once on the way from the chapter to its tasks, and can always be skipped.",
    ],
    rules: [
      `Code keeps only what names an arrow or a box it sent, drops a missing connection that an arrow already draws, and keeps at most ${MOST_MISSING} missing ones.`,
      "The AI never edits the graph, and the graph never changes a level.",
      "The graph is saved as a whole with a version; a save from an older version is refused, with the newer graph.",
      "A KC that left the map disappears with its arrows and comes back with them.",
    ],
    failures: [
      "The call fails or meets the Daily limit: nothing is marked, and Compare stays.",
    ],
    stored: [
      "graphs: one per Course, with boxes, groups, arrows and the last comparison.",
    ],
    differences: [],
    calls: ["graph"],
  },
  task: {
    title: "Task, help and feedback",
    by: "ai",
    line: "The Student solves a task; one call judges each step, and code turns the steps into one verdict per KC.",
    plain: [
      "The Student types the answer or sends photos of their paper; on a computer, a QR code opens the task on their phone.",
      "The feedback call writes down what it read from photos, lists the flaws of each step and says why, without giving the solution away. Code judges each step from its flaws.",
      "With a mistake or something missing, the Student may correct the answer once, and then it counts. Help gives hints and answers side questions, and the solution is never refused.",
    ],
    rules: [
      "A step without flaws is right, with only small ones a slip, with a wrong one wrong, otherwise open.",
      "When code finds every final result right, a wrong step becomes a slip; an open one stays open.",
      "A KC's verdict is the worst of its steps after the correction. A step that help gave away is With help unless it is wrong, and so is one that is right only after the correction. A step not corrected stays wrong, and a KC without a judged step is open.",
      "A Prerequisite the answer used correctly is right, unless the task tests it itself.",
      "When the AI is unsure of the task's own solution, every KC is open.",
      "Feedback ignores the Daily limit, since the answer is already handed in. Help keeps to it.",
      "The Student can correct what the AI read from the photos: the answer is judged again from that text, and its earlier verdicts leave the count.",
      "Showing the solution gives away every step not yet right and settles the answer.",
      '"That\'s not right" takes a verdict out of the count.',
      `An answer holds at most ${MOST_PHOTOS} photos. They are deleted when the session ends, or ${PHOTO_DAYS} days after they were sent; what was read stays.`,
      "Once an answer is settled, the passages of the KCs judged wrong are improved (see Asking and improving).",
    ],
    failures: [
      "The feedback call fails: the page says it did not work, and the Student hands the answer in again.",
      "The photos can't be read: the page asks for a better photo, and nothing is judged.",
      "The help call fails or meets the Daily limit: the page says so.",
    ],
    stored: [
      "answers: the text or photos, what was read, the judgement before and after the correction, and the help used.",
      "results: one verdict per KC, with the day and the mistake in one line. Only added to; a dispute marks it.",
    ],
    differences: [],
    calls: ["feedback", "help"],
  },
  tasks: {
    title: "Tasks prepared",
    by: "ai",
    below: "task",
    line: "One call drafts the tasks for groups of KCs, and a second solves each one whose solution isn't printed, without seeing it.",
    plain: [
      "Each group of KCs gets a real Exercise the Student hasn't had here, whose KCs were all taught or are at least With help; without one, a new task by the AI, with the closest Exercise as its model.",
      "One call drafts all of them: a new task's statement, and for every task the solution in steps, each with its KC, its part and what an answer must show. A small program computes every number.",
      "A second call solves each task whose solution isn't printed, without seeing it, and code compares the final results.",
    ],
    rules: [
      `At most ${MOST_TASKS} at once. A group that an open task of the session already covers is skipped, so preparing again makes no call.`,
      "Of the fitting Exercises, the one with the most of the group's KCs wins, then the highest Priority, then map order. No Exercise is used twice.",
      `The call sees the last ${EARLIER_TASKS_SEEN} tasks on the same KCs, so a new task asks something else.`,
      "A KC that needed help gets one short question about that spot: its last mistake, or what the hinted step had to show.",
      "Numbers come from the program, never from the model. Code writes them as a textbook in the Course language does, and keeps the final results in mathjs form.",
      `When the program fails, the results differ or the solver says the statement lacks something, the job is drafted again with the reason: ${MOST_ROUNDS} rounds in all, the last without a program or final results.`,
      "In the last round an Exercise gives way to a new task without numbers, and the Student's own exercise stays as sent and is marked unsure.",
      'A word missing its non-ASCII letters ("Krper" for "Körper") makes a draft damaged; it is drafted again with those words named.',
      "A printed solution is trusted and not solved again.",
      "KCs that can't be tested in writing are stored with the verdict untestable, and the app leaves them out.",
      'An Exercise is shown without the description of a picture that is shown, and without page leftovers such as "Nebenrechnung"; what is stored stays as printed.',
    ],
    failures: [
      "The tasks call fails or meets the Daily limit, or a last round fails: the run ends, what was stored stays, and the preparation tries again (see Preparing ahead).",
    ],
    stored: [
      "tasks: the statement or its Exercise, the pictures, the steps, the solution, the final results and why the AI is unsure; task_kcs: its KCs.",
    ],
    differences: [
      "The design takes an Exercise only when all its KCs were taught; the code also takes one whose KCs are With help or better.",
    ],
    calls: ["tasks", "solve"],
  },
  levels: {
    title: "Levels and dates",
    by: "code",
    line: "Code counts every verdict into a level and a date for each KC, and mixes what is due into the tasks from earlier days.",
    plain: [
      "Every KC is New, With help, Alone or Kept, calculated on every read from its results in the order they came. Alone and Kept come back on a date.",
      "What is due comes back in the tasks from earlier days, several KCs that belong together in one task.",
    ],
    rules: [
      "Right or slip: New and With help become Alone, Alone becomes Kept on a later day, and Kept goes to its next longer gap; each at most once a day.",
      "With help: New becomes With help, the others stay, and the next session brings one short question on that spot.",
      "Wrong: Kept becomes Alone, Alone becomes With help, New stays New. The next session brings the KC again when it has a chapter.",
      "Open changes nothing, and a disputed result doesn't count.",
      `Alone comes back the next day, Kept after ${KEPT_GAPS.join(", ")} days, the last gap repeating, but never later than half the time left until the exam.`,
      "The first right after help on an Alone or Kept KC answers its short question: the KC keeps the level and date it had.",
      "A KC a chapter taught that no task really tested comes back the day after the chapter was read.",
      `Tasks from earlier days: up to ${KCS_PER_TASK} KCs that are due and share an Exercise, a Topic or a Prerequisite, filled up with related ones due within ${COMES_ALONG_DAYS} days; at most ${TASKS_PER_SESSION} tasks, the highest Priority first.`,
    ],
    failures: [],
    stored: [
      "Nothing: levels and dates are calculated from results on every read.",
    ],
    differences: [],
    calls: [],
    table: levelTable(),
  },
};

/** The box a call belongs to, by its trace name; null for another call. */
export const callBox = (name: string): BoxId | null =>
  (Object.keys(BOXES) as BoxId[]).find((id) =>
    (BOXES[id].calls as string[]).includes(name),
  ) ?? null;

/** Whether a value, such as `?box=` of a URL, names a box. */
export const isBox = (value: unknown): value is BoxId =>
  typeof value === "string" && Object.hasOwn(BOXES, value);

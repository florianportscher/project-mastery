import type { Tables } from "@/lib/supabase/database.types";

/**
 * The data of How tutoring works: each table tutoring and the Brief write,
 * with every column, who writes and reads it; what tutoring only reads,
 * only calculates, and what leaves the app.
 */

const OWNED = {
  owner: "The Student.",
  course_id: "The Course.",
};

/** A table of the database, as How tutoring works describes it. */
type TableText<T extends DescribedTable> = {
  holds: string;
  /** Every column: a new one fails the typecheck until it is described. */
  columns: Record<keyof Tables<T>, string>;
  writes: string[];
  reads: string[];
};

type DescribedTable =
  | "sessions"
  | "session_preparations"
  | "chapters"
  | "chapter_kcs"
  | "graphs"
  | "tasks"
  | "task_kcs"
  | "answers"
  | "results"
  | "ai_usage"
  | "briefs"
  | "brief_messages"
  | "brief_excluded_materials"
  | "exam_scopes";

export const TABLES: { [T in DescribedTable]: TableText<T> } = {
  sessions: {
    holds:
      "One row per session. Where the Student stands in it is calculated, not stored.",
    columns: {
      ...OWNED,
      id: "The session.",
      chapter_id: "Its chapter; empty before it has one.",
      started_on: "The Student's local day it started on.",
      started_at: "When it started.",
      self_rating:
        "What the Student said instead of the quick questions: new, seen or can_do.",
      chapter_read_on:
        "The day the Student pressed on from the chapter to its tasks.",
      question: "The Student's own question its chapter answers.",
      rating: "The Student's rating of the session, 1 to 5.",
      rating_note: "A short note with the rating.",
      finished_at: "When it ended; empty while it is open.",
    },
    writes: [
      "Next step: starts and ends it, stores the day the chapter was read and the rating.",
      "Quick questions: the self-rating.",
      "Own question: a new session with the question.",
      "Preparing ahead: its chapter.",
    ],
    reads: [
      "Next step",
      "Chapter: the question and the rating",
      "Tasks prepared",
      "Session reports",
    ],
  },
  session_preparations: {
    holds: "The last preparation of a Course: one row per Course.",
    columns: {
      ...OWNED,
      status: "preparing, done or failed.",
      need: "The need it prepares, or the one it failed on.",
      stage: "How far the need is: writing or checking.",
      started_at: "When it started; one older than 15 minutes counts as lost.",
      finished_at: "When it ended.",
    },
    writes: [
      "Next step: starts one through the database, which lets one of two at once through, and stores a start that failed.",
      "Preparing ahead and Tasks prepared: the need, the stage and the end.",
    ],
    reads: ["Next step: Preparing and Try again"],
  },
  chapters: {
    holds: "A chapter written for the Student, with its last change.",
    columns: {
      ...OWNED,
      id: "The chapter.",
      text: "Markdown with LaTeX; links name the Material's id and page.",
      previous_text: "The text before the last change, for Undo and the marks.",
      question: "The Student's last question about it.",
      reply: "The reply to that question.",
      version:
        "Counts the changes, so a change applies to the version it was made from.",
      status: "writing, checking, checked, unchecked or failed.",
      created_at: "When it was started.",
      updated_at: "When it last changed.",
    },
    writes: [
      "Chapter: starts it, writes, checks and fixes it",
      "Asking and improving",
    ],
    reads: [
      "The chapter page",
      "Chapter",
      "Asking and improving",
      "Session reports",
    ],
  },
  chapter_kcs: {
    holds:
      "The KCs a chapter teaches, in order; each KC in at most one chapter.",
    columns: {
      ...OWNED,
      chapter_id: "The chapter.",
      kc_id: "The KC.",
      position: "Its place in the chapter, from the plan's order.",
    },
    writes: ["Chapter: when it starts"],
    reads: [
      "Next step",
      "Own question: which KCs have a chapter",
      "Graph: the loose boxes",
      "Asking and improving: the chapter of a wrong KC",
      "Tasks prepared: which KCs were taught",
    ],
  },
  graphs: {
    holds:
      "The Student's concept graph of a Course, read and written as a whole. The AI never edits it.",
    columns: {
      ...OWNED,
      boxes: "One per KC, with its place and group.",
      groups: "The named groups, with place and size.",
      arrows: "The arrows between KCs, each with what it means.",
      comparison:
        "The last comparison: the wrong arrows and missing connections.",
      version: "Counts the saves; a save from an older version is refused.",
      updated_at: "When it was last saved.",
    },
    writes: ["Graph: the Student's saves and the comparison"],
    reads: ["Graph"],
  },
  tasks: {
    holds:
      "What the Student answers: a quick question, an Exercise as printed, a new task, short questions, an own exercise, or a Mock exam task.",
    columns: {
      ...OWNED,
      id: "The task.",
      session_id:
        "The session it was made for; a finished session's tasks stay.",
      kind: "quick, exercise, new, short or own.",
      earlier: "Brought from earlier days.",
      statement: "Markdown with LaTeX.",
      choices: "A quick question's choices, without I don't know.",
      correct_choice: "The right choice of a quick question.",
      exercise_id: "The Exercise it uses as printed, or a new task's model.",
      pictures: "The pictures that belong to it.",
      steps:
        "The solution in steps, each with its KC and what an answer must show.",
      solution: "The worked solution.",
      final_answers: "The final results code can compare.",
      unsure: "Why the AI is unsure of its own solution.",
      exam_run_id: "The Mock exam run it belongs to.",
      created_at: "When it was made.",
    },
    writes: [
      "Quick questions",
      "Own question: the exercise as read",
      "Tasks prepared: new tasks, and an own task's steps",
      "The Mock exam",
    ],
    reads: [
      "Next step",
      "The task page",
      "Tasks prepared: the earlier tasks on the same KCs",
      "Chapter",
      "Session reports",
    ],
  },
  task_kcs: {
    holds: "The KCs a task tests.",
    columns: {
      ...OWNED,
      task_id: "The task.",
      kc_id: "The KC.",
    },
    writes: [
      "Quick questions",
      "Own question",
      "Tasks prepared",
      "The Mock exam",
    ],
    reads: ["Next step", "Tasks prepared", "Session reports"],
  },
  answers: {
    holds: "What the Student answered to a task, and how it was judged.",
    columns: {
      ...OWNED,
      id: "The answer.",
      task_id: "The task.",
      choice: "A quick question's choice; empty for I don't know.",
      text: "What the Student typed.",
      photos: "Where the photos are stored; emptied when they are deleted.",
      read: "What the AI read from the photos, as the Student may correct it.",
      help: "The hints, side questions and steps given away.",
      judgement: "The flaws of each step, before the correction.",
      correction: "The Student's corrected answer.",
      corrected_judgement: "The flaws of each step after the correction.",
      created_at: "When it was handed in.",
    },
    writes: [
      "Quick questions: the choice",
      "Task, help and feedback: the text, photos, reading, help and judgement",
      "Tasks prepared: an empty answer for an untestable task",
      "Next step and photo expiry: the photos deleted",
    ],
    reads: [
      "Next step",
      "Task, help and feedback",
      "Tasks prepared",
      "Session reports",
    ],
  },
  results: {
    holds:
      "One verdict per KC of an answer. Only added to; levels and dates are calculated from it.",
    columns: {
      ...OWNED,
      id: "The result.",
      answer_id: "The answer.",
      kc_id: "The KC.",
      verdict: "right, slip, with_help, wrong, open or untestable.",
      day: "The Student's local day of the answer.",
      mistake: "What went wrong, in one line.",
      disputed:
        "That's not right, or a new reading: the verdict no longer counts.",
      created_at: "When it was added.",
    },
    writes: [
      "Task, help and feedback: the verdicts, and the flag of a dispute",
      "Tasks prepared: untestable for a KC that can't be tested in writing",
    ],
    reads: [
      "Plan and Levels and dates",
      "Next step",
      "Tasks prepared",
      "Asking and improving: the mistakes",
      "Session reports",
    ],
  },
  ai_usage: {
    holds: "One row per model call, for the Daily limit and the cost.",
    columns: {
      id: "The record.",
      owner: "The Student the call was for.",
      task: "The task, such as tutoring or brief.",
      model_id: "The model.",
      input_tokens: "Tokens sent.",
      cached_input_tokens: "Tokens read from the provider's cache.",
      output_tokens: "Tokens received.",
      cost_usd: "The cost from the price table.",
      estimated:
        "No usage was reported, so it was estimated from what was sent.",
      reply_id:
        "A streamed reply's id when one is given; tutoring and the Brief leave it empty.",
      chat_id: "From the old Chats; always empty now.",
      created_at: "When the call ended.",
    },
    writes: ["The route: every call, and the Brief's reply when it ends"],
    reads: ["The Daily limit before each call", "Settings"],
  },
  briefs: {
    holds: "The Brief's fixed answers about the exam, and its notes.",
    columns: {
      ...OWNED,
      exam_date: "The exam's date.",
      goal: "pass, good_grade or master_everything.",
      goal_share: "The share of the exam the goal needs, in percent.",
      similarity:
        "How alike the exam is to the old ones: same, similar or rough.",
      open_book: "Open book.",
      formula_sheet: "A formula sheet is allowed.",
      calculator: "A calculator is allowed.",
      scope_confirmed: "The scope questions were asked.",
      reserved_exam_answered: "The question about Reserved exams was answered.",
      notes: "Everything else the Student said, one fact per line.",
      notes_updated_at: "When a note was last added.",
      created_at: "When the Brief started.",
      updated_at: "When an answer last changed.",
    },
    writes: [
      "The Brief's call: saveBrief and addNote",
      "The Brief: created empty, with its opening message, when it starts",
    ],
    reads: [
      "The Brief's call",
      "Plan: the goal, its share, the similarity and the exam date",
      "Chapter: the notes",
      "Levels and dates: the exam date",
    ],
  },
  brief_messages: {
    holds: "The Brief's conversation, in order.",
    columns: {
      ...OWNED,
      id: "The message.",
      role: "user or assistant.",
      parts: "The text and tool calls.",
      model_id: "The model of an AI reply.",
      created_at: "When it was stored.",
    },
    writes: [
      "The Brief's call: the Student's message, the opening and each reply",
    ],
    reads: ["The Brief's call: the whole conversation", "The Brief page"],
  },
  brief_excluded_materials: {
    holds: "The Materials the exam doesn't cover.",
    columns: {
      ...OWNED,
      material_id: "The Material.",
    },
    writes: ["The Brief's call: saveBrief"],
    reads: [
      "The Brief's call",
      "Plan, and every call through the one reader of the Materials",
    ],
  },
  exam_scopes: {
    holds: "Topics the exam leaves out or stresses, with the Student's words.",
    columns: {
      ...OWNED,
      id: "The scope.",
      topic_id: "The Topic, with the Topics inside it.",
      scope: "excluded or emphasized.",
      words: "The Student's confirmation, word for word.",
      created_at: "When it was stored.",
    },
    writes: ["The Brief's call: setExamScope"],
    reads: ["The Brief's call", "Plan: Priority and what it leaves out"],
  },
};

/** What tutoring reads of the map build and the Materials, and never writes. */
export const READ_ONLY = [
  "kcs, prerequisite_links and topic_kcs: the KCs, their Prerequisites and Topics.",
  "exercises and exams: the Exercises and which old exams they come from. The Brief marks which exams are old exams and which are Reserved exams; nothing of tutoring writes them.",
  "materials and material_pages: the pages, with their pictures.",
];

/** What is only calculated, never stored. */
export const CALCULATED = [
  "The plan: Priority, the order of the KCs and the goal's line.",
  "Levels and dates of every KC, from results.",
  "Where the Student stands in a session, and its next step.",
  "What the preparation still needs.",
  "Each step's verdict, from the flaws the feedback call lists.",
];

/** What leaves the app, and to whom. */
export const LEAVES = [
  "AI Gateway and the model's provider, or Gemini in local development: every call's prompt, with the pages of the Materials, the Student's answers and photos, and the Brief's conversation.",
  "Langfuse, when tracing is set up: every call's input and output, the Student's id and the call's name.",
  "Vercel Workflow: each workflow step's input and result, such as ids and the drafted tasks with their solutions.",
];

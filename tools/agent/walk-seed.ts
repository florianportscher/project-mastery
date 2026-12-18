import { randomUUID } from "node:crypto";

/**
 * The data `agent walk` seeds for the student: one full Course with every
 * page filled, and one small Course for each other state a page can be in
 * (empty, waiting, failed, a session at its end). Plain SQL for the local
 * stack, run as the database owner.
 */

type Value = string | number | boolean | null | object | Raw;
/** SQL written as is, such as `now()`. */
type Raw = { sql: string };
const raw = (sql: string): Raw => ({ sql });

function literal(value: Value): string {
  if (value === null) return "null";
  if (typeof value === "number" || typeof value === "boolean")
    return String(value);
  if (typeof value === "string") return `'${value.replaceAll("'", "''")}'`;
  if ("sql" in value && typeof value.sql === "string") return value.sql;
  return `${literal(JSON.stringify(value))}::jsonb`;
}

function insert(table: string, rows: Record<string, Value>[]): string {
  if (rows.length === 0) return "";
  const columns = Object.keys(rows[0]!);
  const values = rows.map(
    (row) => `(${columns.map((c) => literal(row[c] ?? null)).join(", ")})`,
  );
  return `insert into ${table} (${columns.join(", ")}) values\n  ${values.join(",\n  ")};\n`;
}

const day = (offset: number) => raw(`current_date + ${offset}`);
const at = (offsetMinutes: number) =>
  raw(`now() + interval '${offsetMinutes} minutes'`);

/** The ids the walk opens pages with. */
export type StudentSeed = {
  main: {
    courseId: string;
    topicId: string;
    materialId: string;
    chapterIds: string[];
    answeredTaskId: string;
    settledTaskId: string;
    runningRunId: string;
    gradedRunId: string;
  };
  emptyId: string;
  waiting: { courseId: string; chapterId: string; runId: string };
  failed: { courseId: string; chapterId: string; runId: string };
  quickId: string;
  doneId: string;
};

/** A file the seed stores in Storage: its path, for the caller to upload. */
type Upload = string;

const TOPICS: Array<[string, string, string[]]> = [
  [
    "Limits and continuity",
    "When does a function settle on a value?",
    [
      "Limits of sequences",
      "Limits of functions and their one-sided variants",
      "Continuity and the intermediate value theorem",
    ],
  ],
  [
    "Differentiation",
    "How fast does a quantity change?",
    [
      "The derivative as the slope of the tangent line",
      "Product, quotient and chain rule",
      "Derivatives of inverse functions, logarithms and exponential functions",
      "Implicit differentiation",
      "Mean value theorem",
      "L'Hôpital's rule for indeterminate forms such as 0/0 and ∞/∞",
      "Monotonicity and extrema from the first derivative",
      "Concavity, inflection points and the second derivative test",
      "Curve sketching",
      "Taylor polynomials and the remainder term in Lagrange form",
    ],
  ],
  [
    "Integration",
    "How do small pieces add up to a whole?",
    [
      "Antiderivatives",
      "The fundamental theorem of calculus",
      "Integration by substitution",
      "Integration by parts",
      "Partial fraction decomposition of rational functions before integrating",
      "Improper integrals",
      "Area between curves",
      "Volumes of solids of revolution",
      "Arc length",
    ],
  ],
  [
    "Series",
    "When does an infinite sum have a value?",
    [
      "Convergence tests for series",
      "Power series and radius of convergence",
      "Complex numbers in polar form",
    ],
  ],
  [
    "Differential equations",
    "How does a rate of change determine a function?",
    [
      "Separable differential equations",
      "Linear first-order differential equations with an integrating factor",
      "Second-order linear differential equations with constant coefficients",
    ],
  ],
  [
    "Several variables",
    "How do functions of more than one variable change?",
    [
      "Partial derivatives",
      "Gradient and directional derivative",
      "Lagrange multipliers for extrema under constraints",
      "Double integrals over rectangles and general regions",
    ],
  ],
];

/** Which KCs (by their place in TOPICS, from 0) each old exam task tests. */
const EXAM_TASKS = [
  [[4, 5], [10, 11], [14, 15], [16], [8], [25]],
  [[4], [14], [15, 16], [9, 10], [23], [28]],
];
/** Tasks of a problem sheet, which are no old exam. */
const SHEET_TASKS = [[11], [11, 12], [26], [26, 27]];

const CHAPTER_TEXT = (names: string[]) =>
  `## ${names[0]}

${names.map((name) => `**${name}** is one of the ideas this chapter teaches.`).join(" ")} Read it once from top to bottom, then try the tasks.

The derivative of $f$ at $x_0$ is the limit of the difference quotient:

$$f'(x_0) = \\lim_{h \\to 0} \\frac{f(x_0 + h) - f(x_0)}{h}$$

### A worked example

Take $f(x) = x^2$. The difference quotient is $\\frac{(x_0+h)^2 - x_0^2}{h} = 2x_0 + h$, which tends to $2x_0$. So $f'(x) = 2x$, and at $x_0 = 3$ the tangent has slope $6$.

### What to watch for

1. A limit must exist from both sides.
2. A function can be continuous without being differentiable, as $|x|$ at $0$ shows.
3. Write the variable you differentiate by, so that $\\frac{d}{dx}$ and $\\frac{d}{dt}$ never get mixed up.
`;

/**
 * The SQL that stores the student's Courses, and the Storage paths of the
 * files it references. Each call makes new ids.
 */
export function studentSeedSql(owner: string): {
  sql: string;
  uploads: Upload[];
  seed: StudentSeed;
} {
  const uploads: Upload[] = [];
  let sql = "";
  const add = (part: string) => (sql += part);

  const course = (name: string) => {
    const id = randomUUID();
    add(insert("courses", [{ id, owner, name }]));
    return id;
  };
  const owned = (courseId: string) => ({ owner, course_id: courseId });
  const material = (
    courseId: string,
    name: string,
    position: number,
    extra: Record<string, Value> = { parse_status: "parsed" },
  ) => {
    const id = randomUUID();
    const storagePath = `${owner}/${courseId}/${id}`;
    uploads.push(storagePath);
    add(
      insert("materials", [
        {
          id,
          ...owned(courseId),
          name,
          media_type: "application/pdf",
          size_bytes: 1000,
          storage_path: storagePath,
          position,
          ...extra,
        },
      ]),
    );
    return id;
  };
  /** Stores KCs under one Topic each, with a chunk that teaches them. */
  const map = (
    courseId: string,
    materialId: string,
    topics: typeof TOPICS,
  ): { kcIds: string[]; topicIds: string[] } => {
    const kcIds: string[] = [];
    const topicIds: string[] = [];
    topics.forEach(([name, question, kcs], t) => {
      const topicId = randomUUID();
      const chunkId = randomUUID();
      topicIds.push(topicId);
      add(
        insert("topics", [
          {
            id: topicId,
            ...owned(courseId),
            name,
            central_question: question,
            position: t,
          },
        ]),
      );
      add(
        insert("chunks", [
          {
            id: chunkId,
            ...owned(courseId),
            material_id: materialId,
            position: t,
            page_from: 1,
            page_to: 1,
            label: "content",
            heading: name,
            markdown: `${name}: ${kcs.join(", ")}.`,
          },
        ]),
      );
      const ids = kcs.map(() => randomUUID());
      add(
        insert(
          "kcs",
          kcs.map((kc, k) => ({
            id: ids[k]!,
            ...owned(courseId),
            name: kc,
            description: `${kc}: what it says and how to use it.`,
            origin: "content",
            position: kcIds.length + k,
          })),
        ),
      );
      add(
        insert(
          "topic_kcs",
          ids.map((kcId, k) => ({
            topic_id: topicId,
            kc_id: kcId,
            owner,
            position: k,
          })),
        ),
      );
      add(
        insert(
          "kc_sources",
          ids.map((kcId) => ({
            ...owned(courseId),
            kc_id: kcId,
            chunk_id: chunkId,
          })),
        ),
      );
      kcIds.push(...ids);
    });
    return { kcIds, topicIds };
  };
  const chapter = (
    courseId: string,
    kcIds: string[],
    names: string[],
    status = "checked",
  ) => {
    const id = randomUUID();
    add(
      insert("chapters", [
        {
          id,
          ...owned(courseId),
          text: status === "checked" ? CHAPTER_TEXT(names) : "",
          version: status === "checked" ? 1 : 0,
          status,
        },
      ]),
    );
    add(
      insert(
        "chapter_kcs",
        kcIds.map((kcId, position) => ({
          chapter_id: id,
          course_id: courseId,
          kc_id: kcId,
          owner,
          position,
        })),
      ),
    );
    return id;
  };
  const session = (courseId: string, extra: Record<string, Value>): string => {
    const id = randomUUID();
    add(insert("sessions", [{ id, ...owned(courseId), ...extra }]));
    return id;
  };
  /** A task of a session or a Mock exam, with its answer and verdicts. */
  const task = (
    courseId: string,
    kcIds: string[],
    {
      session: sessionId = null,
      run = null,
      exercise = null,
      statement,
      answer,
      verdicts,
      verdictDay = 0,
    }: {
      session?: string | null;
      run?: string | null;
      exercise?: string | null;
      statement: string;
      /** What the Student wrote, and how each step was judged. */
      answer?: { text: string; judgements: string[] };
      /** Settles the answer with one verdict per KC. */
      verdicts?: string[];
      verdictDay?: number;
    },
  ) => {
    const id = randomUUID();
    add(
      insert("tasks", [
        {
          id,
          ...owned(courseId),
          session_id: sessionId,
          exam_run_id: run,
          exercise_id: exercise,
          kind: exercise ? "exercise" : "new",
          statement,
          steps: kcIds.map((kcId, i) => ({
            kcId,
            shows: `Step ${i + 1}: the rule applied correctly`,
            part: kcIds.length > 1 ? String.fromCharCode(97 + i) : null,
          })),
          solution: kcIds
            .map((_, i) => `${i + 1}. Apply the rule and simplify.`)
            .join("\n"),
          final_answers: [],
        },
      ]),
    );
    add(
      insert(
        "task_kcs",
        kcIds.map((kcId) => ({ task_id: id, kc_id: kcId, ...owned(courseId) })),
      ),
    );
    if (!answer) return id;
    const answerId = randomUUID();
    add(
      insert("answers", [
        {
          id: answerId,
          ...owned(courseId),
          task_id: id,
          text: answer.text,
          help: [],
          judgement: kcIds.map((kcId, i) => ({
            step: i,
            kcId,
            judgement: answer.judgements[i] ?? "right",
            reason:
              answer.judgements[i] === "wrong"
                ? "The inner derivative is missing: the chain rule multiplies by it, so the result is off by a factor of 2x."
                : "Right: each step follows from the one before.",
          })),
        },
      ]),
    );
    if (verdicts)
      add(
        insert(
          "results",
          kcIds.map((kcId, i) => ({
            ...owned(courseId),
            answer_id: answerId,
            kc_id: kcId,
            verdict: verdicts[i] ?? "right",
            day: day(verdictDay),
            mistake:
              verdicts[i] === "wrong" ? "Forgot the inner derivative" : null,
          })),
        ),
      );
    return id;
  };
  /** Old exams with their Exercises, each in a chunk of `materialId`. */
  let exercisePosition = 0;
  const exams = (
    courseId: string,
    materialId: string,
    kcIds: string[],
    names: string[],
    tasks: number[][][],
  ) =>
    names.map((name, e) => {
      const examId = randomUUID();
      add(
        insert("exams", [
          {
            id: examId,
            ...owned(courseId),
            name,
            position: e,
            confirmed: true,
          },
        ]),
      );
      const exerciseIds = tasks[e]!.map((kcs) => {
        const chunkId = randomUUID();
        const exerciseId = randomUUID();
        const position = exercisePosition++;
        add(
          insert("chunks", [
            {
              id: chunkId,
              ...owned(courseId),
              material_id: materialId,
              position: 100 + position,
              page_from: 1,
              page_to: 1,
              label: "exercise",
              heading: `Task ${position + 1}`,
              markdown: `Task ${position + 1}: compute and justify each step.`,
            },
          ]),
        );
        add(
          insert("exercises", [
            {
              id: exerciseId,
              ...owned(courseId),
              exam_id: examId,
              difficulty: 2,
              position,
              question_chunk_id: chunkId,
            },
          ]),
        );
        add(
          insert(
            "exercise_kcs",
            kcs.map((k) => ({
              ...owned(courseId),
              exercise_id: exerciseId,
              kc_id: kcIds[k]!,
            })),
          ),
        );
        return { exerciseId, kcs: kcs.map((k) => kcIds[k]!) };
      });
      return { examId, exercises: exerciseIds };
    });

  // The full Course.
  const mainId = course("Calculus for Engineering Students, Winter Term 2026");
  const notes = material(mainId, "Lecture notes", 0);
  const oldExams = material(mainId, "Old exams 2023 and 2024", 1);
  const { kcIds, topicIds } = map(mainId, notes, TOPICS);
  const names = TOPICS.flatMap(([, , kcs]) => kcs);
  add(
    insert("briefs", [
      {
        ...owned(mainId),
        exam_date: day(12),
        goal: "pass",
        similarity: "similar",
      },
    ]),
  );
  add(
    insert(
      "prerequisite_links",
      [
        [3, 4],
        [4, 5],
        [13, 14],
        [14, 15],
        [15, 16],
        [2, 7],
      ].map(([from, to]) => ({
        ...owned(mainId),
        from_kc: kcIds[from!]!,
        to_kc: kcIds[to!]!,
      })),
    ),
  );
  exercisePosition = 0;
  const [exam2023, exam2024] = exams(
    mainId,
    oldExams,
    kcIds,
    ["Exam 2023", "Exam 2024"],
    EXAM_TASKS,
  );
  // A problem sheet: Exercises outside the old exams.
  for (const kcs of SHEET_TASKS) {
    const chunkId = randomUUID();
    const position = exercisePosition++;
    add(
      insert("chunks", [
        {
          id: chunkId,
          ...owned(mainId),
          material_id: notes,
          position: 100 + position,
          page_from: 2,
          page_to: 2,
          label: "exercise",
          markdown: `Sheet task ${position + 1}.`,
        },
      ]),
    );
    const exerciseId = randomUUID();
    add(
      insert("exercises", [
        {
          id: exerciseId,
          ...owned(mainId),
          exam_id: null,
          difficulty: 1,
          position,
          question_chunk_id: chunkId,
        },
      ]),
    );
    add(
      insert(
        "exercise_kcs",
        kcs.map((k) => ({
          ...owned(mainId),
          exercise_id: exerciseId,
          kc_id: kcIds[k]!,
        })),
      ),
    );
  }

  const chapterKcs = [
    [3, 4],
    [13, 14],
    [15, 16],
  ];
  const chapterIds = chapterKcs.map((ks) =>
    chapter(
      mainId,
      ks.map((k) => kcIds[k]!),
      ks.map((k) => names[k]!),
    ),
  );
  // Two finished sessions: their chapters' ideas are learned or need help.
  const first = session(mainId, {
    chapter_id: chapterIds[0]!,
    started_on: day(-3),
    started_at: at(-3 * 24 * 60),
    chapter_read_on: day(-3),
    finished_at: at(-3 * 24 * 60 + 40),
  });
  for (const k of [3, 4])
    task(mainId, [kcIds[k]!], {
      session: first,
      statement: `Differentiate $f(x) = (3x^2 + 1)^4$ and explain which rule you used.`,
      answer: { text: "f'(x) = 24x(3x^2+1)^3", judgements: ["right"] },
      verdicts: ["right"],
      verdictDay: -3,
    });
  const second = session(mainId, {
    chapter_id: chapterIds[1]!,
    started_on: day(-1),
    started_at: at(-24 * 60),
    chapter_read_on: day(-1),
    finished_at: at(-24 * 60 + 35),
  });
  task(mainId, [kcIds[13]!, kcIds[14]!], {
    session: second,
    statement: "Compute $\\int_0^2 (x^3 - x)\\,dx$.",
    answer: {
      text: "F(x) = x^4/4 - x^2/2, so F(2) - F(0) = 2",
      judgements: ["right", "right"],
    },
    verdicts: ["with_help", "right"],
    verdictDay: -1,
  });
  // The open session: the chapter is read, one task settled, one answered.
  const open = session(mainId, {
    chapter_id: chapterIds[2]!,
    started_on: day(0),
    chapter_read_on: day(0),
  });
  const settledTaskId = task(mainId, [kcIds[15]!, kcIds[16]!], {
    session: open,
    statement:
      "Compute $\\int 2x \\cos(x^2)\\,dx$ by substitution, then $\\int x e^x\\,dx$ by parts.",
    answer: {
      text: "a) sin(x^2) + C\nb) x e^x + C",
      judgements: ["right", "wrong"],
    },
    verdicts: ["right", "wrong"],
  });
  const answeredTaskId = task(mainId, [kcIds[15]!], {
    session: open,
    statement:
      "Compute $\\int_0^1 \\frac{2x}{1 + x^2}\\,dx$. Name the substitution you use and change the bounds.",
    answer: {
      text: "u = 1 + x^2, du = 2x dx, so the integral is ln(2)",
      judgements: ["slip"],
    },
  });
  add(
    insert("graphs", [
      {
        ...owned(mainId),
        boxes: [
          { kcId: kcIds[3], x: 24, y: 48, groupId: "g1" },
          { kcId: kcIds[4], x: 24, y: 128, groupId: "g1" },
          { kcId: kcIds[13], x: 480, y: 60, groupId: null },
          { kcId: kcIds[14], x: 480, y: 200, groupId: null },
        ],
        groups: [
          {
            id: "g1",
            name: "Differentiation",
            x: 20,
            y: 20,
            width: 380,
            height: 220,
            compared: true,
          },
        ],
        arrows: [
          {
            id: "a1",
            from: kcIds[3],
            to: kcIds[4],
            text: "the rules compute the slope without a limit",
            compared: true,
          },
          {
            id: "a2",
            from: kcIds[13],
            to: kcIds[14],
            text: "an antiderivative evaluates the integral",
            compared: true,
          },
          {
            id: "a3",
            from: kcIds[4],
            to: kcIds[13],
            text: "integration undoes differentiation",
            compared: true,
          },
        ],
        comparison: {
          at: new Date().toISOString(),
          wrong: [
            {
              arrowId: "a3",
              reason:
                "Antiderivatives undo the derivative itself, not the product, quotient and chain rule.",
            },
          ],
          missing: [
            {
              from: kcIds[3],
              to: kcIds[14],
              text: "The fundamental theorem links the derivative to the integral.",
            },
          ],
        },
      },
    ]),
  );
  // Mock exams: one graded, one running.
  const gradedRunId = randomUUID();
  add(
    insert("exam_runs", [
      {
        id: gradedRunId,
        ...owned(mainId),
        exam_id: exam2023!.examId,
        minutes: 90,
        prepared_at: at(-2 * 24 * 60 - 5),
        started_at: at(-2 * 24 * 60),
        started_on: day(-2),
        handed_in_at: at(-2 * 24 * 60 + 80),
        graded_at: at(-2 * 24 * 60 + 82),
      },
    ]),
  );
  exam2023!.exercises.forEach(({ exerciseId, kcs }, i) =>
    task(mainId, kcs, {
      run: gradedRunId,
      exercise: exerciseId,
      statement: `Task ${i + 1}. Compute and justify each step.`,
      answer:
        i === 5
          ? undefined
          : {
              text: `My answer to task ${i + 1}.`,
              judgements: kcs.map((_, s) =>
                i === 2 && s === 1 ? "wrong" : i === 4 ? "slip" : "right",
              ),
            },
    }),
  );
  const runningRunId = randomUUID();
  add(
    insert("exam_runs", [
      {
        id: runningRunId,
        ...owned(mainId),
        exam_id: exam2024!.examId,
        minutes: 600,
        prepared_at: at(-10),
        started_at: at(-5),
        started_on: day(0),
      },
    ]),
  );
  exam2024!.exercises.forEach(({ exerciseId, kcs }, i) =>
    task(mainId, kcs, {
      run: runningRunId,
      exercise: exerciseId,
      statement: `Task ${i + 1}. Compute and justify each step.`,
    }),
  );

  // An empty Course: no Materials yet.
  const emptyId = course("Statistics");

  // A Course whose work is still being made.
  const waitingId = course("Organic Chemistry: Reaction Mechanisms");
  const waitingNotes = material(waitingId, "Mechanisms script", 0);
  material(waitingId, "Exam 2025", 1, {
    parse_status: "parsing",
    pages_done: 3,
    pages_total: 12,
  });
  const waitingMap = map(waitingId, waitingNotes, [
    [
      "Substitution reactions",
      "How does one group replace another?",
      ["SN1 mechanism", "SN2 mechanism", "Leaving groups"],
    ],
  ]);
  const waitingChapter = chapter(
    waitingId,
    [waitingMap.kcIds[0]!],
    ["SN1 mechanism"],
    "writing",
  );
  session(waitingId, { started_on: day(0) });
  add(
    insert("session_preparations", [
      {
        ...owned(waitingId),
        status: "preparing",
        stage: "writing",
        need: { kind: "quick", next: waitingMap.kcIds, basics: [] },
      },
    ]),
  );
  exercisePosition = 0;
  const [waitingExam] = exams(
    waitingId,
    waitingNotes,
    waitingMap.kcIds,
    ["Exam 2024"],
    [[[0], [1, 2]]],
  );
  const waitingRun = randomUUID();
  add(
    insert("exam_runs", [
      {
        id: waitingRun,
        ...owned(waitingId),
        exam_id: waitingExam!.examId,
        minutes: 60,
      },
    ]),
  );

  // A Course where each piece of work failed.
  const failedId = course("Microeconomics");
  const failedNotes = material(failedId, "Slides week 1 to 6", 0);
  material(failedId, "Scanned exam", 1, {
    parse_status: "failed",
    parse_failure: "The file has no readable pages.",
  });
  const failedMap = map(failedId, failedNotes, [
    [
      "Consumer choice",
      "What does a household buy?",
      ["Budget constraint", "Indifference curves", "Utility maximization"],
    ],
  ]);
  const failedChapter = chapter(
    failedId,
    [failedMap.kcIds[0]!],
    ["Budget constraint"],
    "failed",
  );
  session(failedId, { started_on: day(0) });
  add(
    insert("session_preparations", [
      {
        ...owned(failedId),
        status: "failed",
        finished_at: raw("now()"),
      },
    ]),
  );
  exercisePosition = 0;
  const [failedExam] = exams(
    failedId,
    failedNotes,
    failedMap.kcIds,
    ["Exam 2024"],
    [[[0, 1], [2]]],
  );
  const failedRun = randomUUID();
  add(
    insert("exam_runs", [
      {
        id: failedRun,
        ...owned(failedId),
        exam_id: failedExam!.examId,
        minutes: 60,
        preparation_failed: true,
      },
    ]),
  );

  // A Course whose session reaches its end on the next visit.
  const doneId = course("Physics I");
  const doneNotes = material(doneId, "Mechanics notes", 0);
  const doneMap = map(doneId, doneNotes, [
    [
      "Kinematics",
      "How does a body move?",
      ["Velocity and acceleration as derivatives"],
    ],
  ]);
  const doneChapter = chapter(doneId, doneMap.kcIds, [
    "Velocity and acceleration as derivatives",
  ]);
  const doneSession = session(doneId, {
    chapter_id: doneChapter,
    started_on: day(0),
    chapter_read_on: day(0),
  });
  task(doneId, doneMap.kcIds, {
    session: doneSession,
    statement: "A ball's height is $h(t) = 20t - 5t^2$. When is it highest?",
    answer: { text: "h'(t) = 20 - 10t = 0, so t = 2 s", judgements: ["right"] },
    verdicts: ["right"],
  });

  // A Course whose session waits at its quick questions.
  const quickId = course("Organic chemistry II");
  const quickNotes = material(quickId, "Reaction notes", 0);
  const quickMap = map(quickId, quickNotes, [
    [
      "Elimination reactions",
      "When does a molecule lose a group?",
      ["E1 mechanism", "E2 mechanism"],
    ],
  ]);
  const quickSession = session(quickId, { started_on: day(0) });
  const quickTask = randomUUID();
  add(
    insert("tasks", [
      {
        id: quickTask,
        ...owned(quickId),
        session_id: quickSession,
        kind: "quick",
        statement:
          "Which statement about the rate of an E2 reaction is right for a strong, bulky base and a secondary halide?",
        choices: [
          "It depends on the concentration of the halide only",
          "It depends on the concentrations of the halide and of the base",
          "It does not depend on the base at all, because the leaving group decides",
        ],
        correct_choice: 1,
      },
    ]),
  );
  add(
    insert(
      "task_kcs",
      quickMap.kcIds.map((kcId) => ({
        task_id: quickTask,
        kc_id: kcId,
        ...owned(quickId),
      })),
    ),
  );
  return {
    sql,
    uploads,
    seed: {
      main: {
        courseId: mainId,
        topicId: topicIds[1]!,
        materialId: notes,
        chapterIds,
        answeredTaskId,
        settledTaskId,
        runningRunId,
        gradedRunId,
      },
      emptyId,
      waiting: {
        courseId: waitingId,
        chapterId: waitingChapter,
        runId: waitingRun,
      },
      failed: {
        courseId: failedId,
        chapterId: failedChapter,
        runId: failedRun,
      },
      quickId,
      doneId,
    },
  };
}

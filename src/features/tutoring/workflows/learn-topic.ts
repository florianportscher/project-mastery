import type { ModelMessage } from "ai";
import {
  checkMessage,
  correctMessage,
  explanationMessage,
  factsMessage,
  findingsText,
  lengthProblem,
  nextTaskMessage,
  passageAgain,
  passageMessage,
  planMessage,
  readerMessage,
  solveMessage,
  sourcesMessage,
  tryMessage,
  writeAgain,
  writeMessage,
  type TopicTexts,
} from "@/features/tutoring/ai/topic-messages";
import { guideOf, wordsFor } from "@/features/tutoring/domain/chapter-guide";
import {
  applyRepairs,
  cutsOf,
  formProblems,
  markUncertain,
  problemsOf,
  tidyChapter,
  type Problem,
  withoutBrokenDrawings,
  wordCount,
} from "@/features/tutoring/domain/chapter";
import {
  namedFigures,
  type FigurePage,
} from "@/features/tutoring/domain/figures";
import { block, fields, isNone } from "@/features/tutoring/domain/marked-text";
import {
  callStep,
  failTopic,
  keepChoice,
  keptChoice,
  openChapter,
  openTopic,
  storeChapter,
  storePassage,
  takeSources,
  type MarkedPassage,
  type TopicTask,
} from "@/features/tutoring/workflows/topic-steps";
import {
  giveTask,
  loadAnswer,
  storeVerdict,
  type AfterVerdict,
  type Verdict,
} from "@/features/tutoring/workflows/task-steps";
import type { PagePicture } from "@/features/tutoring/workflows/page-pictures";
import type { Turn } from "@/features/tutoring/workflows/turn-steps";

/** What the Student waits for on a topic's page. */
export type TopicJob =
  /** Find a first or a next task, by the step of the topic. */
  | { kind: "task" }
  /** Judge the answer, then go on with what comes after it. */
  | { kind: "answer" }
  | { kind: "chapter" }
  | ({ kind: "passage" } & MarkedPassage);

/**
 * The tutor's work on one topic: finds a task, checks the answer to it or what
 * the Student explained, writes the chapter for them or changes a passage they
 * marked (docs/rebuild.md). It works on the turn it was started for and changes
 * nothing when a later one has begun.
 */
export async function learnTopic(
  sessionId: string,
  turn: number,
  job: TopicJob,
): Promise<void> {
  "use workflow";
  const run: Turn = { sessionId, turn };
  try {
    switch (job.kind) {
      case "task":
        await Promise.all([findTask(run), choosePassagesAhead(run)]);
        return;
      case "answer": {
        const after = await checkAnswer(run);
        if (after === "chapter") return await writeChapter(run);
        return after === "next task" ? await findTask(run) : undefined;
      }
      case "chapter":
        return await writeChapter(run);
      case "passage":
        return await changePassage(run, job);
    }
  } catch (error) {
    if (error instanceof Superseded) return;
    if (!(error instanceof Stopped)) {
      console.error("The tutor's work on the topic failed:", error);
    }
    await failTopic(
      run,
      error instanceof Stopped
        ? error.message
        : "Something went wrong. Please try again.",
    );
  }
}

/** Ends the work with a reason for the Student. */
class Stopped extends Error {}
/** The Course is gone, or a later turn has begun. */
class Superseded extends Error {}

function present<T>(value: T | null): T {
  if (value === null) throw new Superseded();
  return value;
}

/** How often a call may use its tools before it has to answer. */
const MAX_STEPS = 8;

type Talk = { text: string; messages: ModelMessage[] };

/**
 * Asks until there is an answer without a tool. One that failed, was cut off
 * or lacks what `usable` looks for is asked for once more.
 */
async function talk(
  run: Turn,
  task: TopicTask,
  messages: ModelMessage[],
  {
    progress,
    pictures,
    usable = Boolean,
  }: {
    progress?: string;
    pictures?: PagePicture[];
    usable?: (text: string) => unknown;
  } = {},
): Promise<Talk> {
  for (let attempt = 1; attempt <= 2; attempt++) {
    let sofar = messages;
    for (let step = 1; step <= MAX_STEPS; step++) {
      const result = await callStep(run, task, sofar, {
        progress,
        pictures,
      });
      if (result.kind === "gone") throw new Superseded();
      if (result.kind === "limit") throw new Stopped(result.reason);
      if (result.kind === "useless") break;
      if (result.kind === "text") {
        if (usable(result.text)) return result;
        break;
      }
      sofar = result.messages;
    }
  }
  throw new Stopped("The AI gave no usable answer. Please try again.");
}

const ask = async (
  run: Turn,
  task: TopicTask,
  content: string,
  options?: Parameters<typeof talk>[3],
) => (await talk(run, task, [{ role: "user", content }], options)).text;

const as = (
  use: PagePicture["use"],
  pages: readonly FigurePage[],
): PagePicture[] => pages.map((page) => ({ ...page, use }));

/** A task that a separate call could solve, before the Student sees it. */
async function findTask(run: Turn): Promise<void> {
  const texts = present(await openTopic(run, "Finding a task for you"));
  let flaw = "";
  for (let attempt = 1; attempt <= 2; attempt++) {
    const [call, message] = texts.isPractising
      ? (["next_task", nextTaskMessage(texts, flaw)] as const)
      : (["try_task", tryMessage(texts, flaw)] as const);
    const found = await ask(run, call, message, {
      pictures: as("exercise", texts.figures.shown),
      usable: (text) => block(text, "TASK"),
    });
    const text = block(found, "TASK");
    const figures = namedFigures(block(found, "FIGURE"), texts.figures.shown);
    if (!figures) {
      flaw = `${text}\n\nWhat is wrong with it: a page under FIGURE can't be shown to the student. Name only pages of exercises whose picture you got, one page per line and nothing else on it, such as Script p. 3, or describe the figure in words.`;
      continue;
    }
    const solved = await ask(run, "solve", solveMessage(texts, text), {
      progress: "Solving it first, to be sure that it works",
      pictures: [
        ...as("task", figures),
        ...as("solution", texts.figures.hidden),
      ],
      usable: (answer) => block(answer, "RESULT"),
    });
    flaw = block(solved, "FLAW");
    if (isNone(flaw)) {
      const source = block(found, "SOURCE");
      return giveTask(run, {
        text,
        source: isNone(source) ? "" : source.slice(0, 300),
        materialIds: texts.materialIds,
        readAt: texts.readAt,
        figures,
        solution: ["RESULT", "SOLUTION", "NEEDED", "DEFENSIBLE"]
          .map((name) => `=== ${name} ===\n${block(solved, name)}`)
          .join("\n"),
      });
    }
    flaw = `${text}\n\nWhat is wrong with it: ${flaw}`;
  }
  throw new Stopped("No good task was found for this topic.");
}

/** What the two judging calls answer, as it is stored. */
const VERDICTS = {
  correct: "correct",
  wrong: "wrong",
  unclear: "unclear",
  complete: "correct",
  false: "wrong",
  gap: "unclear",
} as const satisfies Record<string, Verdict["verdict"]>;

function verdictOf(answer: string): Verdict | null {
  const { verdict: word = "", mistake = "" } = fields(
    block(answer, "VERDICT"),
    ["verdict", "place", "mistake", "right"],
  );
  const feedback = block(answer, "TO THE STUDENT");
  const verdict = Object.entries(VERDICTS).find(([each]) =>
    new RegExp(`^\\W*${each}\\b`, "i").test(word),
  )?.[1];
  return verdict && feedback
    ? { verdict, mistake: isNone(mistake) ? "" : mistake, feedback }
    : null;
}

/** Judges the answer to a task, or what the Student explained. */
async function checkAnswer(run: Turn): Promise<AfterVerdict> {
  const task = present(await loadAnswer(run));
  if (task.kind === "explain") {
    const texts = present(await openTopic(run, "Listening to you"));
    const heard = await ask(
      run,
      "check_explanation",
      explanationMessage(texts, task),
      { usable: verdictOf },
    );
    return storeVerdict(run, task.id, verdictOf(heard)!);
  }
  const texts = present(await openTopic(run, "Checking your answer"));
  const checked = await ask(run, "check_answer", checkMessage(texts, task), {
    pictures: [
      ...as("task", task.figures),
      ...as("solution", texts.figures.hidden),
    ],
    usable: verdictOf,
  });
  return storeVerdict(run, task.id, verdictOf(checked)!);
}

/** Everything a choice of passages is made from. */
const choiceRestsOn = (texts: TopicTexts & { asOf: Array<string | null> }) =>
  JSON.stringify([sourcesMessage(texts), texts.asOf]);

/**
 * Chooses the passages of the chapter while the Student gets and tries the
 * first task, so that they wait less for it. When that fails, or they are
 * faster, the chapter's own turn chooses them.
 */
async function choosePassagesAhead({ sessionId, turn }: Turn): Promise<void> {
  const run: Turn = { sessionId, turn, isAhead: true };
  try {
    const texts = await openTopic(run, "");
    if (!texts || texts.isPractising) return;
    const about = choiceRestsOn(texts);
    if (await keptChoice(run, about)) return;
    const choice = await ask(run, "chapter_sources", sourcesMessage(texts));
    await keepChoice(run, about, choice);
  } catch (error) {
    console.error("Choosing the passages ahead failed:", error);
  }
}

async function writeChapter(run: Turn): Promise<void> {
  const texts = present(await openTopic(run, "Finding the right passages"));
  const choice =
    (await keptChoice(run, choiceRestsOn(texts))) ??
    (await ask(run, "chapter_sources", sourcesMessage(texts)));
  const sources = present(await takeSources(run, choice));
  const plan = await ask(run, "chapter_plan", planMessage(texts, sources), {
    progress: "Planning and calculating",
    usable: (text) => block(text, "PARTS"),
  });
  const guide = guideOf(plan, texts.mayBeOverview);
  const written = await talk(
    run,
    "chapter_write",
    [{ role: "user", content: writeMessage(texts, sources, plan, guide) }],
    { progress: "Writing the chapter", usable: chapterOf },
  );
  let chapter = chapterOf(written.text);
  // A short chapter isn't worth the wait for a reader.
  const read =
    guide.isOverview || texts.brief
      ? ""
      : await ask(
          run,
          "chapter_reader",
          readerMessage(texts, sources, plan, chapter),
          { progress: "Reading it through your eyes" },
        );
  const findings = [
    ...problemsOf(read),
    ...formProblems(chapter),
    ...lengthProblem(
      chapter,
      wordsFor({ isOverview: guide.isOverview, isBrief: texts.brief }),
    ),
  ];
  // Small findings alone are corrected, and not worth a second version.
  let small: Problem[] = [];
  if (findings.every(({ serious }) => !serious)) {
    small = [...findings, ...cutsOf(read)];
  } else {
    const again = await talk(
      run,
      "chapter_write",
      [
        ...written.messages,
        {
          role: "user",
          content: writeAgain(
            findingsText(findings),
            block(read, "CUT") || "none",
          ),
        },
      ],
      { progress: "Writing it again, clearer", usable: chapterOf },
    );
    const second = chapterOf(again.text);
    // Much shorter, it is a fragment or a list of changes.
    if (wordCount(second) > 0.5 * wordCount(chapter)) chapter = second;
  }
  chapter = await corrected(run, texts, sources.pages, chapter, small);
  await storeChapter(run, withoutBrokenDrawings(chapter), sources.moves, guide);
}

/** The chapter of an answer, also when its mark at the top is missing. */
const chapterOf = (text: string): string => {
  const marked = block(text, "CHAPTER");
  return tidyChapter(marked || (/^# /.test(text) ? text : ""));
};

const factsOf = async (run: Turn, message: string, progress?: string) =>
  problemsOf(
    await ask(run, "chapter_facts", message, {
      progress,
      usable: (text) => /^={3,}\s*PROBLEMS/im.test(text),
    }),
  );

/**
 * Corrects what cannot be shown, the small things that the reader found and,
 * where that check is switched on, what is false. Then the corrected chapter
 * is checked once more, and what is still in doubt is marked for the Student.
 */
async function corrected(
  run: Turn,
  { student, checksFacts }: TopicTexts & { checksFacts: boolean },
  pages: string,
  chapter: string,
  small: readonly Problem[],
): Promise<string> {
  const problems = [
    ...small,
    ...(checksFacts
      ? await factsOf(run, factsMessage(pages, chapter), "Checking the facts")
      : []),
    ...formProblems(chapter),
  ];
  if (problems.length === 0) return chapter;
  const changed = applyRepairs(
    chapter,
    await ask(
      run,
      "chapter_correct",
      correctMessage(pages, student, chapter, problems),
      { progress: "Correcting it" },
    ),
  );
  // A repair that cuts a formula or a question in two does more harm than good.
  const repaired =
    formProblems(changed).length > formProblems(chapter).length
      ? chapter
      : changed;
  if (!checksFacts) return repaired;
  const open = await factsOf(
    run,
    factsMessage(pages, repaired),
    "Checking it once more",
  );
  return markUncertain(
    repaired,
    open.filter(({ serious }) => serious),
  );
}

const isReply = (text: string) =>
  block(text, "REPLY") &&
  (/^\W*keep/i.test(block(text, "DECISION")) || block(text, "PASSAGE"));

/**
 * Changes the passage the Student marked, or says why it stays. A new
 * passage is checked like the chapter it stands in.
 */
async function changePassage(run: Turn, marked: MarkedPassage): Promise<void> {
  const texts = present(await openTopic(run, "Looking at your note"));
  const { chapter, pages, moves } = present(await openChapter(run));
  let messages: ModelMessage[] = [
    {
      role: "user",
      content: passageMessage(pages, texts.student, chapter, marked),
    },
  ];
  for (let attempt = 1; ; attempt++) {
    const answer = await talk(run, "chapter_passage", messages, {
      usable: isReply,
    });
    const reply = block(answer.text, "REPLY");
    if (/^\W*keep/i.test(block(answer.text, "DECISION"))) {
      return storePassage(run, marked, { replacement: null, reply, moves });
    }
    const passage = tidyChapter(block(answer.text, "PASSAGE"));
    const problems = [
      ...formProblems(passage),
      ...(texts.checksFacts
        ? await factsOf(
            run,
            factsMessage(
              pages,
              chapter.replace(marked.passage, () => passage),
              passage,
            ),
          )
        : []),
    ].filter(({ serious }) => serious);
    if (problems.length === 0 || attempt === 2) {
      const replacement = withoutBrokenDrawings(
        markUncertain(passage, problems),
      );
      if (!replacement.trim()) {
        throw new Stopped("The new drawing did not work. Please try again.");
      }
      return storePassage(run, marked, { replacement, reply, moves });
    }
    messages = [
      ...answer.messages,
      { role: "user", content: passageAgain(problems) },
    ];
  }
}

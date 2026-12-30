import type {
  CourseMap,
  Part,
  SourceDocument,
} from "@/features/tutoring/domain/course-map";
import type { FilePart } from "@/features/tutoring/domain/file-parts";
import {
  connected,
  partsToPlace,
} from "@/features/tutoring/domain/joined-course";
import type { Answer } from "@/features/tutoring/workflows/ask-preparation";
import {
  cutTopics,
  failPreparation,
  findParts,
  finishPreparation,
  joinParts,
  listTasks,
  matchSolutions,
  placeQuestions,
  startPreparation,
  type Preparation,
} from "@/features/tutoring/workflows/prepare-steps";

/**
 * Prepares a Course once its Materials are read (docs/rebuild.md). First each
 * Material by itself: its lectures, sheets and exams, and their topics and
 * tasks. Then a small step over all of them: the order of the lectures, what
 * is taught twice or announced, the topic of every question and the question
 * of every printed solution. An answer that is no use is asked for once more.
 * A later attempt or a deleted Course stops it quietly.
 */
export async function prepareCourse(
  courseId: string,
  attempt: number,
): Promise<void> {
  "use workflow";
  const run: Preparation = { courseId, attempt };
  try {
    const documents = await startPreparation(run);
    if (!documents) return;
    const files = await atOnce(documents, (each) => readParts(run, each));
    const parts = files.flat();
    if (parts.every(({ topics }) => topics.length === 0)) {
      throw new Stopped(
        "Your materials hold no lecture or script that explains the subject. Upload the slides or the script, then try again.",
        { startOver: true },
      );
    }
    const course = await askTwice(() => joinParts(run, documents, parts));
    const hasQuestions = course.questions.length > 0;
    const [placed, solved] = await Promise.all([
      atOnce(partsToPlace(course), (part) => placeAll(run, course, part)),
      atOnce(
        course.parts.filter(({ kind }) => hasQuestions && kind === "solutions"),
        (part) => askTwice(() => matchSolutions(run, course, part)),
      ),
    ]);
    await finishPreparation(run, connected(course, placed, solved));
  } catch (error) {
    if (error instanceof Superseded) return;
    if (!(error instanceof Stopped)) {
      console.error("Preparing the Course failed:", error);
    }
    await failPreparation(
      run,
      error instanceof Stopped
        ? error.message
        : "The course could not be prepared. Please try again.",
      error instanceof Stopped && error.startOver,
    );
  }
}

/**
 * The parts of one Material with their topics and tasks. It depends on no
 * other Material, so it runs as soon as this one is read.
 */
export async function readParts(
  run: Preparation,
  document: SourceDocument,
): Promise<FilePart[]> {
  const found = await askTwice(() => findParts(run, document));
  return atOnce(found, async (part) => {
    const [cuts, tasks] = await Promise.all([
      atOnce(part.portions, (portion) =>
        askTwice(() => cutTopics(run, document, part, portion)),
      ),
      part.hasTasks
        ? askTwice((isLast) => listTasks(run, document, part, isLast))
        : null,
    ]);
    const { title, kind, place, call } = part;
    return {
      title,
      kind,
      place,
      printed: cuts[0]?.printed ?? "",
      plan: cuts.map(({ plan }) => plan).find(Boolean) ?? "",
      topics: cuts.flatMap(({ topics }) => topics),
      aside: cuts.flatMap(({ aside }) => aside),
      questions: tasks?.questions ?? [],
      calls: {
        find_parts: [call],
        cut_topics: cuts.map((cut) => cut.call),
        list_tasks: tasks?.calls ?? [],
      },
    };
  });
}

/** The topic of every question of a part; what was forgotten is asked again. */
async function placeAll(run: Preparation, course: CourseMap, part: Part) {
  const first = await askTwice(() => placeQuestions(run, course, part));
  const forgotten = course.questions
    .filter((question) => question.part === part.id)
    .map(({ id }) => id)
    .filter((id) => !first.questions.some((placed) => placed.id === id));
  if (forgotten.length === 0) return { part: part.id, ...first };
  const second = await askTwice(() =>
    placeQuestions(run, course, part, forgotten),
  );
  return {
    part: part.id,
    calls: [...first.calls, ...second.calls],
    questions: [...first.questions, ...second.questions],
  };
}

/**
 * Ends the preparation with a reason for the Student. With `startOver`, the
 * answers so far led to it, so the next attempt asks for all of them again.
 */
class Stopped extends Error {
  readonly startOver: boolean;
  constructor(reason: string, { startOver = false } = {}) {
    super(reason);
    this.startOver = startOver;
  }
}

/** The Course is gone, or another attempt works on it. */
export class Superseded extends Error {}

/** The value of an answer, asked for once more when it was no use. */
async function askTwice<T>(
  ask: (isLast: boolean) => Promise<Answer<T>>,
): Promise<T> {
  let answer = await ask(false);
  if (answer.kind === "useless") answer = await ask(true);
  if (answer.kind === "value") return answer.value;
  if (answer.kind === "gone") throw new Superseded();
  throw new Stopped(
    answer.kind === "limit"
      ? answer.reason
      : "The AI gave no usable answer. Please try again.",
  );
}

/** Runs `work` on all items at the same time and gives the results in order. */
const atOnce = <Item, Result>(
  items: Item[],
  work: (item: Item) => Promise<Result>,
): Promise<Result[]> => Promise.all(items.map(work));

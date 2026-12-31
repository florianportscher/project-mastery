import type {
  CourseMap,
  Part,
  SourceDocument,
} from "@/features/tutoring/domain/course-map";
import {
  exercisePortions,
  exercisesOf,
  groupNames,
  withGroups,
  type Exercise,
  type Graded,
  type Grouped,
} from "@/features/tutoring/domain/exercise-groups";
import type { FilePart } from "@/features/tutoring/domain/file-parts";
import {
  connected,
  questionsToPlace,
} from "@/features/tutoring/domain/joined-course";
import { withChangedPart } from "@/features/tutoring/domain/known-course";
import type { Answer } from "@/features/tutoring/workflows/ask-preparation";
import {
  continueParts,
  continueTopics,
  exercisesToSort,
  failPreparation,
  finishPreparation,
  openPart,
  startPreparation,
  type Change,
} from "@/features/tutoring/workflows/map-steps";
import type { Preparation } from "@/features/tutoring/workflows/preparation-loading";
import {
  cutTopics,
  findParts,
  gradeExercises,
  groupExercises,
  joinParts,
  listTasks,
  matchSolutions,
  placeQuestions,
} from "@/features/tutoring/workflows/prepare-steps";

/**
 * Prepares a Course once its Materials are read (docs/rebuild.md), or takes
 * in what was added, replaced or deleted since then. First each new Material
 * by itself: its lectures, sheets and exams, and their topics and tasks. The
 * others stay as the map knows them. Then a small step over all of them: the
 * order of the lectures, what is taught twice or announced, the topic of
 * every question, what every exercise is worth and the question of every
 * printed solution. An answer that
 * is no use is asked for once more. A later attempt or a deleted Course stops
 * it quietly.
 */
export async function prepareCourse(
  courseId: string,
  attempt: number,
): Promise<void> {
  "use workflow";
  const run: Preparation = { courseId, attempt };
  await orFail(run, {}, async () => {
    const { documents, fresh, known } = here(await startPreparation(run));
    const found = await atOnce(fresh, async (each) => {
      const parts = await readParts(run, each.document);
      return each.replaces
        ? here(await continueParts(run, each, parts))
        : parts;
    });
    const all = [...known, ...found.flat()];
    // In the order of the Materials, whichever of them are new.
    const parts = documents.flatMap(({ id }) =>
      all.filter(({ place }) => place.document === id),
    );
    if (parts.every(({ topics }) => topics.length === 0)) {
      throw new Stopped(
        "Your materials hold no lecture or script that explains the subject. Upload the slides or the script, then try again.",
        { startOver: true },
      );
    }
    const course = await askTwice(() => joinParts(run, documents, parts));
    const [placed, sorted, solved] = await Promise.all([
      placeAll(run, course, questionsToPlace(course)),
      sortExercises(run, course),
      atOnce(
        course.parts.filter(({ kind }) => kind === "solutions"),
        (part) => askTwice(() => matchSolutions(run, course, part)),
      ),
    ]);
    await finishPreparation(run, sorted(connected(course, placed, solved)));
  });
}

/**
 * Changes the topics of one lecture as the Student wishes. All others stay,
 * and only the questions about the topics that changed are looked at again.
 */
export async function changeTopics(
  courseId: string,
  attempt: number,
  change: Change,
): Promise<void> {
  "use workflow";
  const run: Preparation = { courseId, attempt };
  await orFail(run, { isChange: true }, async () => {
    const part = await openPart(run, change);
    if (!part) throw new Stopped("This lecture is no longer in your course.");
    const { document, known, toRead } = part;
    const cuts = await atOnce(toRead.portions, (portion) =>
      askTwice(() =>
        cutTopics(run, document, toRead, portion, {
          topics: known.topics,
          wish: change.wish,
        }),
      ),
    );
    const topics = cuts.flatMap((cut) => cut.topics);
    if (topics.length === 0) {
      throw new Stopped("That would leave no topic in this lecture.");
    }
    const continued = here(await continueTopics(run, known, topics));
    const { course, open } = withChangedPart(continued.before, {
      ...known,
      topics: continued.topics,
      aside: cuts.flatMap(({ aside }) => aside),
      calls: { ...known.calls, cut_topics: cuts.map(({ call }) => call) },
    });
    const [placed, sorted] = await Promise.all([
      placeAll(
        run,
        course,
        questionsToPlace(course).map(({ part, questions }) => ({
          part,
          questions: questions.filter((id) => open.includes(id)),
        })),
      ),
      // Those of a map from before there were groups.
      sortExercises(run, course),
    ]);
    await finishPreparation(run, sorted(connected(course, placed, [])));
  });
}

/** Does the work, and tells the Student when it can't go on. */
async function orFail(
  run: Preparation,
  { isChange = false },
  work: () => Promise<void>,
): Promise<void> {
  try {
    await work();
  } catch (error) {
    if (error instanceof Superseded) return;
    const isStopped = error instanceof Stopped;
    if (!isStopped) console.error("Preparing the Course failed:", error);
    await failPreparation(
      run,
      isStopped
        ? error.message
        : isChange
          ? "The topics could not be changed. Please try again."
          : "The course could not be prepared. Please try again.",
      { startOver: isStopped && error.startOver, isChange },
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

/** The topic of each question; what an answer forgot is asked again. */
const placeAll = (
  run: Preparation,
  course: CourseMap,
  parts: Array<{ part: Part; questions: string[] }>,
) =>
  atOnce(
    parts.filter(({ questions }) => questions.length > 0),
    async ({ part, questions }) => {
      const first = await askTwice(() =>
        placeQuestions(run, course, part, questions, false),
      );
      const forgotten = questions.filter(
        (id) => !first.questions.some((placed) => placed.id === id),
      );
      if (forgotten.length === 0) return { part: part.id, ...first };
      const second = await askTwice(() =>
        placeQuestions(run, course, part, forgotten, true),
      );
      return {
        part: part.id,
        calls: [...first.calls, ...second.calls],
        questions: [...first.questions, ...second.questions],
      };
    },
  );

/** The exercises in portions, and once more what the answers forgot. */
async function askPortions<Found extends { questions: string[] }>(
  wanted: Exercise[],
  askOne: (
    portion: Exercise[],
    soFar: readonly Found[],
  ) => Promise<Answer<{ found: Found[]; call: string }>>,
  /** The first call by itself, so that the others know what it found. */
  { firstAlone = false } = {},
): Promise<{ found: Found[]; calls: string[] }> {
  const found: Found[] = [];
  const calls: string[] = [];
  const askEach = async (portions: Exercise[][]) => {
    const soFar = [...found];
    const answers = await atOnce(portions, (portion) =>
      askTwice(() => askOne(portion, soFar), { otherwise: null }),
    );
    for (const answer of answers) {
      if (!answer) continue;
      found.push(...answer.found);
      calls.push(answer.call);
    }
  };
  const portions = exercisePortions(wanted);
  if (firstAlone) await askEach(portions.splice(0, 1));
  if (!firstAlone || found.length > 0) await askEach(portions);
  if (found.length > 0) {
    const isOpen = ({ questions }: Exercise) =>
      !found.some((each) => each.questions.includes(questions[0]!.id));
    await askEach(exercisePortions(wanted.filter(isOpen)));
  }
  return { found, calls };
}

/**
 * Finds the group of the exercises that have none, and what each new one is
 * worth, or all of them when they are measured anew. An exercise without an
 * answer counts as before, and the next update asks again: the topics are
 * worth more than this, so nothing fails for it.
 */
async function sortExercises(
  run: Preparation,
  course: CourseMap,
): Promise<(map: CourseMap) => CourseMap> {
  if (exercisesOf(course).length === 0) return (map) => map;
  const {
    exercises: all,
    exams,
    gradeAgain,
  } = here(await exercisesToSort(run, course));
  const isUngraded = ({ questions }: Exercise) =>
    questions.some(({ weight }) => !weight);
  const toGrade = gradeAgain ? all : all.filter(isUngraded);
  const [grouped, graded] = await Promise.all([
    askPortions<Grouped>(
      all.filter(({ questions }) => questions.some(({ group }) => !group)),
      (portion, soFar) =>
        groupExercises(run, portion, groupNames(course, soFar)),
      { firstAlone: true },
    ),
    askPortions<Graded>(toGrade, (portion) =>
      gradeExercises(run, portion, exams),
    ),
  ]);
  const isMissing = gradeAgain && graded.found.length < toGrade.length;
  return (map) => ({
    ...withGroups(map, grouped.found, graded.found),
    gradeAgain: isMissing || undefined,
    calls: {
      ...map.calls,
      group_exercises: grouped.calls,
      grade_exercises: graded.calls,
    },
  });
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

/** What a step gave, unless its work no longer counts. */
function here<T>(value: T | null): T {
  if (value === null) throw new Superseded();
  return value;
}

/**
 * The value of an answer, asked for once more when it was no use. The work
 * stops when that is no use either, unless there is an `otherwise`.
 */
async function askTwice<T>(
  ask: (isLast: boolean) => Promise<Answer<T>>,
  fallback?: { otherwise: T },
): Promise<T> {
  let answer = await ask(false);
  if (answer.kind === "useless") answer = await ask(true);
  if (answer.kind === "value") return answer.value;
  if (answer.kind === "gone") throw new Superseded();
  if (answer.kind === "useless" && fallback) return fallback.otherwise;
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

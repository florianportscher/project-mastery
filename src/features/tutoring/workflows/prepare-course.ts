import {
  mapParts,
  neighbourIds,
  placeIds,
  taskGroups,
  unplacedIds,
} from "@/features/tutoring/domain/outline";
import {
  joinedMap,
  partLetters,
  withExamWeights,
  withGapsFilled,
  withTasks,
} from "@/features/tutoring/domain/course-map";
import {
  failPreparation,
  fillGaps,
  finishPreparation,
  joinTopics,
  listPortion,
  mapPart,
  placeTasks,
  startPreparation,
  writeOutline,
  type Answer,
  type Preparation,
} from "@/features/tutoring/workflows/prepare-steps";

/**
 * Prepares a Course once its Materials are read: lists what they hold,
 * makes topics of it part by part, joins them to one map, gives every question
 * of the tasks its topic and stores the map (docs/rebuild.md). An answer that is no use is asked for once more. A later attempt or a
 * deleted Course stops it quietly.
 */
export async function prepareCourse(
  courseId: string,
  attempt: number,
): Promise<void> {
  "use workflow";
  const run: Preparation = { courseId, attempt };
  try {
    const source = await startPreparation(run);
    if (!source) return;
    const { documents, portions, atOnce } = source;

    const listed = await inGroups(portions, atOnce, async (portion) => ({
      portion,
      list: await askTwice(() =>
        listPortion(run, {
          portion,
          document: documents.find(({ id }) => id === portion.document)!,
        }),
      ),
    }));
    const outline = await writeOutline(run, documents, listed);
    if (!outline) return;

    const drafts = await inGroups(
      mapParts(outline).map((part, index) => ({
        ...part,
        letters: partLetters(index),
      })),
      atOnce,
      (part) => askTwice(() => mapPart(run, part)),
    );
    const topics = drafts.flat();
    if (topics.length === 0) {
      throw new Stopped("No topic was found in these materials.", {
        startOver: true,
      });
    }

    const joined = joinedMap(
      topics,
      await askTwice(() => joinTopics(run, topics)),
    );
    const places = (
      await inGroups(taskGroups(outline), atOnce, (tasks) =>
        askTwice(() => placeTasks(run, joined, tasks)),
      )
    ).flat();
    let map = withTasks(joined, places);
    const missing = Object.fromEntries(
      places.map((place) => [place.id, place.missing]),
    );
    let unplaced = unplacedIds(outline, map.topics);
    let open = unplaced;
    // What the first answer passes over is asked for once more.
    for (let round = 0; round < 2 && open.length > 0; round++) {
      const asked = open;
      const near = round === 0 ? neighbourIds(outline, asked) : [];
      const filled = await askTwice(() =>
        fillGaps(run, map, asked, near, missing, round > 0),
      );
      map = withGapsFilled(map, filled, asked, near);
      unplaced = unplacedIds(outline, map.topics);
      // A section or an exercise may hold nothing to learn, such as one that
      // only names a file: its list of topics is then empty. A question of an
      // old exam always tests something.
      const inExam = new Set(
        outline.entries.filter(({ kind }) => kind === "exam").flatMap(placeIds),
      );
      open = unplaced.filter(
        (id) =>
          inExam.has(id) ||
          !filled.places.some(
            ({ entry, topics }) => entry === id && topics.length === 0,
          ),
      );
    }
    await finishPreparation(run, withExamWeights(map, outline), unplaced);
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

/** The Course is gone, or a later attempt works on it. */
class Superseded extends Error {}

/** The value of an answer, asked for once more when it was no use. */
async function askTwice<T>(ask: () => Promise<Answer<T>>): Promise<T> {
  let answer = await ask();
  if (answer.kind === "useless") answer = await ask();
  if (answer.kind === "value") return answer.value;
  if (answer.kind === "gone") throw new Superseded();
  throw new Stopped(
    answer.kind === "limit"
      ? answer.reason
      : "The AI gave no usable answer. Please try again.",
  );
}

/** Runs `work` on all items, at most `size` at a time, in order. */
async function inGroups<Item, Result>(
  items: Item[],
  size: number,
  work: (item: Item) => Promise<Result>,
): Promise<Result[]> {
  const results: Result[] = [];
  for (let at = 0; at < items.length; at += size) {
    results.push(...(await Promise.all(items.slice(at, at + size).map(work))));
  }
  return results;
}

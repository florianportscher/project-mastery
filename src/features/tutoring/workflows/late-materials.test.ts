// @vitest-environment node
import { beforeEach, expect, test, vi } from "vitest";
import {
  courseMapSchema,
  type CourseMap,
} from "@/features/tutoring/domain/course-map";
import {
  addLectureAndSolutions,
  giveAnswers,
  TESTING,
  usual,
} from "@/features/tutoring/workflows/preparation-testing";
import {
  COURSE,
  createTutoringDb,
  EXAM,
  fileOf,
  handIn,
  SCRIPT,
  seedPlan,
  STUDENT,
} from "@/features/tutoring/workflows/tutoring-testing";
import { silenceLogs } from "@/lib/log-testing";
import { markAdminClient, type Supabase } from "@/lib/supabase/types";

/** What becomes of the topics when Materials come, change or go. */

vi.mock("server-only", () => ({}));
let db = createTutoringDb();
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => markAdminClient(db as unknown as Supabase),
}));

const { changeTopics, prepareCourse } = await import("./prepare-course");

let attempt = 0;
async function prepare() {
  attempt += 1;
  begin();
  await prepareCourse(COURSE, attempt);
  expect(db.tables.preparations[0]).toMatchObject({
    status: "ready",
    failure: null,
  });
}
function begin() {
  const now = new Date().toISOString();
  const running = { status: "running", attempt, heartbeat_at: now };
  const [row] = db.tables.preparations;
  if (row) Object.assign(row, running);
  else
    db.tables.preparations.push({
      course_id: COURSE,
      owner: STUDENT,
      failure: null,
      ...running,
    });
}
const map = (): CourseMap =>
  courseMapSchema.parse(JSON.parse(fileOf(db, "map.json")!));
const topicOf = (title: string) =>
  map().topics.find((topic) => topic.title === title);
/** The map in words, without ids and calls. */
const inWords = () => {
  const { topics, parts, questions, announced } = map();
  const titleOf = (id: string | null) =>
    [...topics, ...parts].find((each) => each.id === id)?.title ?? null;
  return {
    topics: topics.map(({ title, part }) => [title, titleOf(part)]),
    questions: questions.map(({ label, topic, solutions }) => [
      label,
      titleOf(topic),
      solutions.length,
    ]),
    announced: announced.map(({ title, after }) => [title, titleOf(after)]),
  };
};
const material = (id: string) =>
  db.tables.materials.find((row) => row.id === id)!;
const remove = (id: string) => {
  const isOther = (row: { id?: unknown; material_id?: unknown }) =>
    row.id !== id && row.material_id !== id;
  db.tables.materials = db.tables.materials.filter(isOther);
  db.tables.chunks = db.tables.chunks.filter(isOther);
};
const own = { course_id: COURSE, owner: STUDENT };
/** The Student has read the chapter of a topic. */
function study(topic: string, chapter = "# A chapter") {
  db.tables.sessions.push({
    ...own,
    id: `session-${topic}`,
    kind: "topic",
    topic,
    step: "read",
    materials_seen_at: new Date().toISOString(),
  });
  db.tables.course_files.push({
    ...own,
    name: `chapters/${topic}.md`,
    content: chapter,
  });
}
/** Another file with these pages of text, one passage each. */
function upload(
  id: string,
  { name, replaces = null }: { name: string; replaces?: string | null },
  pages: string[],
  label = "content",
) {
  db.tables.materials.push({
    ...db.tables.materials[0]!,
    id,
    name,
    replaces_id: replaces,
    storage_path: `${STUDENT}/${COURSE}/${id}`,
  });
  pages.forEach((markdown, position) =>
    db.tables.chunks.push({
      ...db.tables.chunks[0]!,
      id: `${id}-${position}`,
      material_id: id,
      position,
      page_from: position + 1,
      page_to: position + 1,
      heading: null,
      label,
      markdown,
    }),
  );
}
const NEW = "aaaaaaaa-0000-4000-8000-000000000009";

beforeEach(() => {
  db = createTutoringDb();
  attempt = 0;
  silenceLogs("error", "warn");
});

test("week by week gives the same Course as all at once", async () => {
  giveAnswers();
  addLectureAndSolutions(db);
  await prepare();
  const atOnce = inWords();

  db = createTutoringDb();
  attempt = 0;
  giveAnswers();
  await prepare();
  expect(map().topics).toHaveLength(2);
  addLectureAndSolutions(db);
  await prepare();
  expect(inWords()).toEqual(atOnce);
});

test("a late file is taken in without losing anything", async () => {
  giveAnswers();
  await prepare();
  const before = map();
  seedPlan(db, ["P2"]);
  study("t2");
  handIn(db, "42");

  addLectureAndSolutions(db);
  const models = giveAnswers();
  await prepare();

  // Only the new files are looked through.
  expect(models.find_parts.prompts).toHaveLength(2);
  expect(models.cut_topics.prompts).toHaveLength(1);
  expect(models.list_tasks.prompts).toHaveLength(0);
  const now = map();
  expect(now.topics.slice(0, 2)).toEqual(before.topics);
  expect(now.topics.map(({ id }) => id)).toEqual(["t1", "t2", "t3"]);
  for (const part of before.parts) {
    expect(now.parts).toContainEqual(
      expect.objectContaining({ id: part.id, title: part.title }),
    );
  }
  // The kept exam is still P2, and its solutions came in the new file.
  expect(now.questions[0]!.solutions).toHaveLength(1);
  expect(fileOf(db, "plan.json")).toContain('"P2"');
  expect(fileOf(db, "chapters/t2.md")).toBe("# A chapter");
  expect(db.tables.sessions).toHaveLength(1);
  expect(db.tables.tasks).toHaveLength(1);
  expect(db.tables.preparations[0]!.material_ids).toHaveLength(4);
});

test("a topic that a later file teaches again gets its pages as new", async () => {
  giveAnswers();
  await prepare();
  const before = topicOf("Variance")!;

  addLectureAndSolutions(db);
  // Sent by the names of the files: "Another lecture" with one topic is first.
  giveAnswers({
    join_parts: () => ({
      order: [2, 1],
      same: [
        { topic: 3, again: 1 },
        // Two that the Student knows as two stay two.
        { topic: 2, again: 3 },
      ],
      announced: [],
    }),
  });
  await prepare();

  expect(map().topics.map(({ title }) => title)).toEqual(["Mean", "Variance"]);
  const [old, added] = topicOf("Variance")!.places;
  expect(old).toEqual(before.places[0]);
  expect(added).toMatchObject({ pageFrom: 2, added: expect.any(String) });
  expect(topicOf("Variance")!.id).toBe(before.id);

  // The next update keeps the time, so what was seen isn't new again.
  giveAnswers();
  await prepare();
  expect(topicOf("Variance")!.places[1]).toEqual(added);

  // Without the first file it lives on in the second one, begun or not.
  remove(SCRIPT);
  giveAnswers();
  await prepare();
  expect(map().topics).toEqual([
    expect.objectContaining({ id: before.id, places: [added] }),
  ]);
  const { parts, topics } = map();
  expect(parts.find(({ id }) => id === topics[0]!.part)?.title).toBe(
    "Another lecture",
  );
});

test("a deleted file takes its topics along, but not what the Student did", async () => {
  addLectureAndSolutions(db);
  giveAnswers();
  await prepare();
  study("t2");

  remove(SCRIPT);
  giveAnswers();
  await prepare();
  expect(map().topics.map(({ id, places }) => [id, places.length])).toEqual([
    ["t3", 1],
    ["t2", 0],
  ]);
  expect(map().parts.at(-1)).toMatchObject({ title: "Script", gone: true });
  expect(fileOf(db, "chapters/t2.md")).toBe("# A chapter");

  // It is uploaded again: the same lecture, and the topic is there again.
  upload(NEW, { name: "Script" }, ["The mean.", "The variance."]);
  const models = giveAnswers({
    join_parts: (sent) => {
      expect(sent).toContain("(its file was deleted): Script");
      return {
        order: [2, 1],
        // "Another lecture" has the first topic, the new script two.
        same: [{ topic: 4, again: 3 }],
        announced: [],
      };
    },
  });
  await prepare();
  expect(models.join_parts.prompts).toHaveLength(1);
  expect(topicOf("Variance")).toMatchObject({
    id: "t2",
    places: [{ pageFrom: 2, added: expect.any(String) }],
  });
  // The number of the topic that went is not given again.
  expect(topicOf("Mean")!.id).toBe("t4");
  expect(map().parts.map(({ gone }) => gone)).not.toContain(true);
});

test("a kept exam that is deleted and uploaded again is still kept", async () => {
  giveAnswers();
  await prepare();
  const kept = map().parts.find(({ kind }) => kind === "exam")!.id;
  seedPlan(db, [kept]);
  remove(EXAM);
  giveAnswers();
  await prepare();
  expect(map().parts.at(-1)).toMatchObject({ id: kept, gone: true });

  upload(NEW, { name: "Exam 2025" }, ["Problem 1 (10 points)"], "exercise");
  giveAnswers();
  await prepare();
  expect(map().parts.find(({ kind }) => kind === "exam")).toMatchObject({
    id: kept,
    gone: false,
  });
});

const MEAN =
  "The mean is the sum of all values divided by how many of them there are, and one very large value moves it a lot.";
const VARIANCE =
  "The variance is the average of the squared distances of all values to their mean, so it is never below zero.";
const MEDIAN =
  "Added later: the median is the value in the middle of the sorted list, and one very large value hardly moves it at all.";

test("a new version takes the place of the old one, with all that was done", async () => {
  remove(SCRIPT);
  upload(SCRIPT, { name: "Script" }, [MEAN, VARIANCE]);
  giveAnswers();
  await prepare();
  study("t1", "The mean [[Script p. 1]].\n\n[[show: Script p. 2]]");
  study("t2", "The variance [[Script p. 2]].");
  handIn(db, "42");
  Object.assign(db.tables.tasks[0]!, {
    material_ids: [SCRIPT, EXAM],
    figures: [{ materialId: SCRIPT, document: "Script", page: 2 }],
  });

  // With a cover, one more passage, and another title for a topic.
  upload(NEW, { name: "Script", replaces: SCRIPT }, [
    "Statistics",
    MEAN,
    MEDIAN,
    VARIANCE,
  ]);
  const topic = (title: string, from: number, to: number) => ({
    title,
    question: `What is ${title}?`,
    passages: [{ from, to }],
    terms: [],
  });
  giveAnswers({
    cut_topics: () => ({
      place: "",
      plan: [],
      topics: [topic("The middle", 1, 3), topic("Variance", 4, 4)],
      aside: [],
    }),
  });
  await prepare();

  const now = map();
  expect(now.topics.map(({ id, title }) => [id, title])).toEqual([
    ["t1", "The middle"],
    ["t2", "Variance"],
  ]);
  // Only what the old version didn't have is new.
  expect(
    now.topics.flatMap(({ places }) =>
      places.filter(({ added }) => added).map(({ pageFrom }) => pageFrom),
    ),
  ).toEqual([3]);
  expect(now.parts.map(({ id }) => id).toSorted()).toEqual(["P1", "P2"]);
  expect(now.documents.map(({ materialId }) => materialId)).toEqual([
    EXAM,
    NEW,
  ]);
  // What named pages names the ones of the new version.
  expect(fileOf(db, "chapters/t1.md")).toBe(
    "The mean [[Script p. 2]].\n\n[[show: Script p. 4]]",
  );
  expect(fileOf(db, "chapters/t2.md")).toBe("The variance [[Script p. 4]].");
  expect(db.tables.tasks[0]).toMatchObject({
    material_ids: [NEW, EXAM],
    figures: [{ materialId: NEW, page: 4 }],
  });
  expect(db.tables.materials.map(({ id }) => id)).toEqual([EXAM, NEW]);
});

test("a new version read during an update waits for the next one", async () => {
  giveAnswers();
  await prepare();
  giveAnswers({
    place_questions: () => {
      if (!db.tables.materials.some(({ id }) => id === NEW)) {
        upload(NEW, { name: "Script", replaces: SCRIPT }, [
          "The mean.",
          "The variance.",
        ]);
      }
      return usual.place_questions();
    },
  });
  await prepare();
  expect(material(SCRIPT)).toBeDefined();
  expect(map().documents.map(({ materialId }) => materialId)).toContain(SCRIPT);

  giveAnswers();
  await prepare();
  expect(material(SCRIPT)).toBeUndefined();
  expect(
    map()
      .parts.map(({ id }) => id)
      .toSorted(),
  ).toEqual(["P1", "P2"]);
});

test("until a new version is read, the old one is used", async () => {
  giveAnswers();
  await prepare();
  upload(NEW, { name: "Script", replaces: SCRIPT }, ["The mean."]);
  Object.assign(material(NEW), { parse_status: "failed" });
  const models = giveAnswers();
  await prepare();
  expect(models.find_parts.prompts).toHaveLength(0);
  expect(material(SCRIPT)).toBeDefined();
  expect(map().documents.map(({ materialId }) => materialId)).toContain(SCRIPT);
});

test("without any lecture left the topics stay as they were", async () => {
  giveAnswers();
  await prepare();
  const before = map();
  remove(SCRIPT);
  attempt += 1;
  begin();
  await prepareCourse(COURSE, attempt);
  expect(db.tables.preparations[0]).toMatchObject({
    status: "failed",
    failure: expect.stringContaining("no lecture or script"),
  });
  expect(map()).toEqual(before);
});

/** Changes the topics of the script to these, by their passages. */
async function change(topics: Array<[string, number, number]>) {
  const part = map().parts.find(({ title }) => title === "Script")!.id;
  const models = giveAnswers({
    cut_topics: () => ({
      place: "",
      plan: [],
      topics: topics.map(([title, from, to]) => ({
        title,
        question: `What is ${title}?`,
        passages: [{ from, to }],
        terms: [],
      })),
      aside: [],
    }),
    place_questions: () => ({ placed: [{ question: 1, topic: 1 }] }),
  });
  attempt += 1;
  begin();
  await changeTopics(COURSE, attempt, { part, wish: "Join them" });
  return models;
}

test("the topics of one lecture change as the Student wishes, the rest stays", async () => {
  addLectureAndSolutions(db);
  giveAnswers();
  await prepare();
  const before = map();
  study("t2");

  const models = await change([["Mean and variance", 1, 2]]);

  expect(db.tables.preparations[0]).toMatchObject({ status: "ready" });
  const [sent] = models.cut_topics.prompts;
  expect(sent).toContain("1. Mean: What is Mean?");
  expect(sent).toContain("Join them");
  const now = map();
  // The one the Student began goes on.
  expect(now.topics.map(({ id, title }) => [id, title])).toEqual([
    ["t2", "Mean and variance"],
    ["t3", "Test"],
  ]);
  expect(now.announced).toEqual(before.announced);
  expect(now.parts.map(({ id }) => id)).toEqual(
    before.parts.map(({ id }) => id),
  );
  // Only the question about a topic that changed is asked about again.
  expect(models.join_parts.prompts).toHaveLength(0);
  expect(models.match_solutions.prompts).toHaveLength(0);
  expect(models.place_questions.prompts).toHaveLength(1);
  expect(models.place_questions.prompts[0]).not.toContain("(b)");
  expect(now.questions.map(({ topic }) => topic)).toEqual(["t2", null]);
  expect(now.questions[0]!.solutions).toEqual(before.questions[0]!.solutions);

  // A later file doesn't undo it.
  upload(NEW, { name: "Slides" }, ["The mode."]);
  giveAnswers();
  await prepare();
  expect(topicOf("Mean and variance")!.id).toBe("t2");
});

test("of two begun topics that are joined, both keep what was done", async () => {
  giveAnswers();
  await prepare();
  study("t1");
  study("t2");
  await change([["Both", 1, 2]]);
  expect(map().topics.map(({ id, places }) => [id, places.length])).toEqual([
    ["t1", 1],
    ["t2", 0],
  ]);
});

test("a change that fails leaves the topics ready, and says so", async () => {
  giveAnswers();
  await prepare();
  const before = map();
  giveAnswers({ cut_topics: () => new Error("broken") });
  attempt += 1;
  begin();
  await changeTopics(COURSE, attempt, { part: "P1", wish: "Split it" });
  expect(db.tables.preparations[0]).toMatchObject({
    status: "ready",
    failure: "The AI gave no usable answer. Please try again.",
  });
  expect(map()).toEqual(before);
});

test("a question at the end of a lecture gets its topic too", async () => {
  addLectureAndSolutions(db);
  db.tables.chunks.push({
    ...db.tables.chunks[0]!,
    id: "self-test",
    material_id: TESTING,
    position: 2,
    page_from: 3,
    page_to: 3,
    label: "exercise",
    markdown: "Self-test: what does a test compare?",
  });
  const models = giveAnswers({
    cut_topics: (sent) => {
      const cut = usual.cut_topics(sent);
      const repeats = { passages: [{ from: 3, to: 3 }], why: "structure" };
      return sent.includes("Self-test")
        ? { ...cut, aside: [...cut.aside, repeats] }
        : cut;
    },
    list_tasks: (sent) =>
      sent.includes("Self-test")
        ? {
            tasks: [
              {
                label: "Self-test",
                from: 3,
                to: 3,
                points: null,
                questions: [],
              },
            ],
          }
        : usual.list_tasks(),
    place_questions: (sent) =>
      sent.includes("QUESTIONS\n1. Self-test")
        ? { placed: [{ question: 1, topic: 3 }] }
        : usual.place_questions(),
  });
  await prepare();
  expect(
    map().questions.find(({ label }) => label === "Self-test")?.topic,
  ).toBe("t3");
  // Of the lecture it is sent only the page with the question.
  const about = models.place_questions.prompts.find((sent) =>
    sent.includes("Self-test"),
  );
  expect(about).not.toContain("A test compares a sample");
});

import {
  courseMapSchema,
  type CourseMap,
} from "@/features/tutoring/domain/course-map";
import {
  answersModel,
  COURSE,
  fileOf,
  STUDENT,
  type TutoringDb,
} from "@/features/tutoring/workflows/tutoring-testing";
import { useMockModels as answerWith } from "@/lib/ai/testing";

/** Test helpers of the preparation: a Course of four files and its answers. */

export const TESTING = "aaaaaaaa-0000-4000-8000-000000000003";
const SOLUTIONS = "aaaaaaaa-0000-4000-8000-000000000004";

/** A second lecture and the exam's solutions, each a file of its own. */
export function addLectureAndSolutions(db: TutoringDb) {
  const file = (id: string, name: string, texts: [string, string][]) => {
    db.tables.materials.push({
      ...db.tables.materials[0],
      id,
      name,
      position: db.tables.materials.length,
    });
    texts.forEach(([label, markdown], position) =>
      db.tables.chunks.push({
        ...db.tables.chunks[0],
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
  };
  file(TESTING, "Another lecture", [
    ["admin", "Lecture 2: Testing. Next week: Regression"],
    ["content", "A test compares a sample with a claim."],
  ]);
  file(SOLUTIONS, "Solutions", [["content", "1 (a) The variance is 4."]]);
}

const range = (from: number, to = from) => [{ from, to }];
const topic = (title: string, from: number, to = from) => ({
  title,
  question: `What is ${title}?`,
  passages: range(from, to),
  terms: [title],
});

type Answers = Parameters<typeof answersModel>[0];

/** The answers of a preparation without trouble, by what a call was sent. */
export const usual = {
  find_parts: (sent: string) => {
    const [, name = ""] = /MATERIAL: (.+)/.exec(sent) ?? [];
    const kind = name.startsWith("Exam")
      ? "exam"
      : name === "Solutions"
        ? "solutions"
        : "teaching";
    return { parts: [{ title: name, kind, from: 1 }] };
  },
  cut_topics: (sent: string) =>
    sent.includes("MATERIAL: Script")
      ? {
          place: "",
          plan: [],
          topics: [topic("Mean", 1), topic("Variance", 2)],
          aside: [],
        }
      : {
          place: "Lecture 2: Testing. Next week: Regression",
          plan: [],
          topics: [topic("Test", 2)],
          aside: [{ passages: range(1), why: "organisation" }],
        },
  list_tasks: () => ({
    tasks: [
      {
        label: "Problem 1",
        from: 1,
        to: 1,
        points: 10,
        questions: [
          { label: "(a)", points: 8, asks: "Compute the variance" },
          { label: "(b)", points: 2, asks: "Find a path" },
        ],
      },
    ],
  }),
  join_parts: () => ({
    // The files are sent by name, "Another lecture" first.
    order: [2, 1],
    same: [],
    announced: [
      { title: "Regression", after: 1 },
      { title: "Something the model expects", after: null },
    ],
    // Test, Mean, Variance. The last one needs none that comes after it.
    needs: [
      { topic: 1, needs: [{ uses: "variance", topic: 3 }] },
      {
        topic: 3,
        needs: [
          { uses: "mean", topic: 2 },
          { uses: "test", topic: 1 },
        ],
      },
    ],
  }),
  place_questions: () => ({
    placed: [
      { question: 1, topic: 2 },
      { question: 2, topic: null },
    ],
  }),
  group_exercises: (sent: string) => ({
    groups: [{ group: "A", name: "Exercises" }],
    sorted: [...sent.matchAll(/^(\d+)\. /gm)].map(([, number]) => ({
      exercise: Number(number),
      group: "A",
    })),
  }),
  grade_exercises: (sent: string) => ({
    graded: [...sent.matchAll(/^(\d+)\. /gm)].map(([, number]) => ({
      exercise: Number(number),
      minutes: 5,
      counts: "full",
    })),
  }),
  match_solutions: () => ({
    solves: [{ solution: "1 (a)", from: 1, to: 1, question: 1 }],
  }),
} satisfies Record<string, Answers>;

export function giveAnswers(
  over: Partial<Record<keyof typeof usual, Answers>> = {},
) {
  const answers = { ...usual, ...over };
  const models = {
    find_parts: answersModel(answers.find_parts),
    cut_topics: answersModel(answers.cut_topics),
    list_tasks: answersModel(answers.list_tasks),
    join_parts: answersModel(answers.join_parts),
    place_questions: answersModel(answers.place_questions),
    group_exercises: answersModel(answers.group_exercises),
    grade_exercises: answersModel(answers.grade_exercises),
    match_solutions: answersModel(answers.match_solutions),
  };
  answerWith({
    find_parts: models.find_parts.model,
    cut_topics: models.cut_topics.model,
    list_tasks: models.list_tasks.model,
    join_parts: models.join_parts.model,
    place_questions: models.place_questions.model,
    group_exercises: models.group_exercises.model,
    grade_exercises: models.grade_exercises.model,
    match_solutions: models.match_solutions.model,
  });
  return models;
}

/** The id of a file that comes late. */
export const NEW = "aaaaaaaa-0000-4000-8000-000000000009";
export const MEAN =
  "The mean is the sum of all values divided by how many of them there are, and one very large value moves it a lot.";
export const VARIANCE =
  "The variance is the average of the squared distances of all values to their mean, so it is never below zero.";
export const MEDIAN =
  "Added later: the median is the value in the middle of the sorted list, and one very large value hardly moves it at all.";

/** What a Student does with their files, on the database a test has now. */
export function lateFiles(current: () => TutoringDb) {
  const own = { course_id: COURSE, owner: STUDENT };
  const attempt = async (work: (attempt: number) => Promise<void>) => {
    const { preparations } = current().tables;
    const [row] = preparations;
    const running = {
      status: "running",
      attempt: Number(row?.attempt ?? 0) + 1,
      heartbeat_at: new Date().toISOString(),
    };
    if (row) Object.assign(row, running);
    else preparations.push({ ...own, failure: null, ...running });
    await work(running.attempt);
  };
  const map = (): CourseMap =>
    courseMapSchema.parse(JSON.parse(fileOf(current(), "map.json")!));
  return {
    attempt,
    /** An attempt that ends well. */
    run: async (work: (attempt: number) => Promise<void>) => {
      await attempt(work);
      const [row] = current().tables.preparations;
      if (row!.status !== "ready" || row!.failure) {
        throw new Error(`Not ready: ${row!.status}, ${row!.failure}`);
      }
    },
    map,
    topicOf: (title: string) =>
      map().topics.find((topic) => topic.title === title),
    material: (id: string) =>
      current().tables.materials.find((row) => row.id === id)!,
    remove: (id: string) => {
      const { tables } = current();
      const isOther = (row: { id?: unknown; material_id?: unknown }) =>
        row.id !== id && row.material_id !== id;
      tables.materials = tables.materials.filter(isOther);
      tables.chunks = tables.chunks.filter(isOther);
    },
    /** The Student has read the chapter of a topic. */
    study: (topic: string, chapter = "# A chapter") => {
      const { tables } = current();
      tables.sessions.push({
        ...own,
        id: `session-${topic}`,
        kind: "topic",
        topic,
        step: "read",
        materials_seen_at: new Date().toISOString(),
      });
      tables.course_files.push({
        ...own,
        name: `chapters/${topic}.md`,
        content: chapter,
      });
    },
    /** Another file with these pages of text, one passage each. */
    upload: (
      id: string,
      { name, replaces = null }: { name: string; replaces?: string | null },
      pages: string[],
      label = "content",
    ) => {
      const { tables } = current();
      tables.materials.push({
        ...tables.materials[0]!,
        id,
        name,
        replaces_id: replaces,
        storage_path: `${STUDENT}/${COURSE}/${id}`,
      });
      pages.forEach((markdown, position) =>
        tables.chunks.push({
          ...tables.chunks[0]!,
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
    },
  };
}

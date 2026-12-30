import {
  answersModel,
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
  }),
  place_questions: () => ({
    placed: [
      { question: 1, topic: 2 },
      { question: 2, topic: null },
    ],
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
    match_solutions: answersModel(answers.match_solutions),
  };
  answerWith({
    find_parts: models.find_parts.model,
    cut_topics: models.cut_topics.model,
    list_tasks: models.list_tasks.model,
    join_parts: models.join_parts.model,
    place_questions: models.place_questions.model,
    match_solutions: models.match_solutions.model,
  });
  return models;
}

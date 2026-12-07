// @vitest-environment node
// The expected answer of each part (#534): `ask` requires and stores it,
// `grade` returns it with the part's verdict.
import { describe, expect, test, vi } from "vitest";
import { askInputSchema } from "@/features/study/ai/ask-schema";
import {
  tutorTools,
  type QuestionToGrade,
  type TutorToolActions,
} from "@/features/study/ai/tools";

vi.mock("server-only", () => ({}));

const call = { toolCallId: "1", messages: [] } as never;

const actions = {
  getTopic: async () => null,
  findProblems: async () => ({ problems: [] }),
  remember: async () => {},
  ask: async () => ({ questionId: "q-1", problem: null }),
  findQuestion: async () => null,
  saveGrade: async () => [],
  closeQuestion: async () => false,
  findReading: async () => null,
  searchMaterials: async () => [],
  compute: async () => ({ ok: false, error: "unused" }),
} satisfies TutorToolActions;

const part = (expected?: string[]) => ({
  expected,
  prompt: "Q?",
  kcId: "k1",
  form: "short",
  options: null,
});

describe("ask", () => {
  const asking = (expected?: string[]) =>
    askInputSchema.safeParse({
      leadIn: "",
      prompt: "Case.",
      parts: [part(expected)],
    }).success;

  test("every part needs 1 to 3 expected points of at most 300 characters", () => {
    expect(asking(["A."])).toBe(true);
    expect(asking(["A.", "B.", "C."])).toBe(true);
    expect(asking(undefined)).toBe(false);
    expect(asking([])).toBe(false);
    expect(asking(["A.", "B.", "C.", "D."])).toBe(false);
    expect(asking(["x".repeat(301)])).toBe(false);
  });

  test("hands each part's expected points to the store", async () => {
    const asked: Array<Parameters<TutorToolActions["ask"]>[0]> = [];
    await tutorTools({
      ...actions,
      ask: async (question) => {
        asked.push(question);
        return { questionId: "q-2", problem: null };
      },
    }).ask.execute!(
      { leadIn: "", prompt: "Case.", parts: [part(["It."])] } as never,
      call,
    );
    expect(asked[0]!.parts[0]!.expected).toEqual(["It."]);
  });
});

describe("grade", () => {
  test("returns each part's expected points, not older parts without any", async () => {
    const stored = { hints: 0, solutionShown: false };
    const question: QuestionToGrade = {
      id: "q-1",
      kcIds: ["kc-a", "kc-b"],
      retiredKcIds: [],
      parts: [
        { position: 1, kcId: "kc-a", expected: ["Mass flow."], ...stored },
        { position: 2, kcId: "kc-b", expected: null, ...stored },
      ],
      answered: true,
      graded: false,
      sessionEnded: false,
      finalAnswers: null,
    };
    const output = (await tutorTools({
      ...actions,
      findQuestion: async () => question,
    }).grade.execute!(
      {
        results: [
          { position: 1, result: "full", note: "Yes." },
          { position: 2, result: "wrong", note: "No." },
        ],
        help: "none",
      } as never,
      call,
    )) as { parts: Array<{ expected?: string[] }> };
    expect(output.parts.map(({ expected }) => expected)).toEqual([
      ["Mass flow."],
      undefined,
    ]);
  });
});

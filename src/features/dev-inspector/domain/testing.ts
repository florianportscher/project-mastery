import type {
  SessionData,
  SessionAnswer,
  SessionTask,
} from "@/features/dev-inspector/domain/session-data";
import type { DevCall, DevCallDetail } from "@/features/dev-inspector/types";

/** Builders for the tests of the developer view. */

export const devCall = (over: Partial<DevCall> & { id: string }): DevCall => ({
  name: "extract-chapter",
  model: null,
  startTime: "2026-11-20T10:00:00Z",
  endTime: null,
  level: "DEFAULT",
  statusMessage: null,
  inputTokens: 0,
  cachedTokens: 0,
  outputTokens: 0,
  reasoningTokens: null,
  cost: null,
  inputCost: null,
  outputCost: null,
  materialId: null,
  unitKey: null,
  inSession: false,
  refs: [],
  ...over,
});

/** A call as Langfuse stores it: JSON strings of messages with parts. */
export const callDetail = (
  over: Partial<DevCall> & { id: string },
  sent: { system?: string; user: unknown[] },
  answered: unknown,
  reasoning: string[] = [],
): DevCallDetail => ({
  ...devCall(over),
  input: JSON.stringify([
    { role: "system", content: sent.system ?? "Be fair." },
    {
      role: "user",
      parts: sent.user.map((block) =>
        typeof block === "string" ? { type: "text", content: block } : block,
      ),
    },
  ]),
  output: JSON.stringify([
    {
      role: "assistant",
      parts: [
        ...reasoning.map((content) => ({ type: "reasoning", content })),
        {
          type: "text",
          content:
            typeof answered === "string" ? answered : JSON.stringify(answered),
        },
      ],
    },
  ]),
});

export const emptySession: SessionData = {
  session: {
    id: "s1",
    startedAt: "2026-12-01T10:00:00Z",
    finishedAt: null,
    selfRating: null,
    rating: null,
    ratingNote: null,
    question: null,
  },
  chapter: null,
  tasks: [],
  answers: [],
  results: [],
  kcNames: new Map([["k1", "Addition"]]),
};

export const sessionTask = (
  over: Partial<SessionTask> & { id: string },
): SessionTask => ({
  kind: "new",
  earlier: false,
  statement: "Add",
  choices: null,
  correctChoice: null,
  steps: [{ kcId: "k1", shows: "The sum." }],
  solution: null,
  finalAnswers: [],
  unsure: null,
  createdAt: "2026-12-01T10:01:00Z",
  kcIds: ["k1"],
  ...over,
});

export const sessionAnswer = (
  over: Partial<SessionAnswer> & { id: string; taskId: string },
): SessionAnswer => ({
  choice: null,
  text: "x",
  read: null,
  help: [],
  judgement: null,
  correction: null,
  correctedJudgement: null,
  createdAt: "2026-12-01T10:02:00Z",
  ...over,
});

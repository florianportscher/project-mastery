import { replyStopped } from "@/features/tutoring/domain/session";
import {
  failQuestion,
  openQuestion,
  storeReply,
} from "@/features/tutoring/workflows/question-steps";
import { callStep } from "@/features/tutoring/workflows/topic-steps";
import type { Turn } from "@/features/tutoring/workflows/turn-steps";

/** How many calls one reply may take, with a tool's result between them. */
const MAX_STEPS = 8;

/**
 * The tutor's reply to what the Student asks about a topic. It has a turn of
 * its own, so it goes on beside the work on the topic, and changes nothing
 * when a later question has begun.
 */
export async function answerQuestion(
  sessionId: string,
  turn: number,
): Promise<void> {
  "use workflow";
  const run: Turn = { sessionId, turn };
  try {
    const opened = await openQuestion(run);
    if (!opened) return;
    const { figures, isTaskOpen } = opened;
    for (let attempt = 1; attempt <= 2; attempt++) {
      let messages = opened.messages;
      for (let step = 1; step <= MAX_STEPS; step++) {
        const result = await callStep(run, "answer_question", messages, {
          pictures: figures.map((figure) => ({ ...figure, use: "task" })),
          withSolutions: !isTaskOpen,
        });
        if (result.kind === "gone") return;
        if (result.kind === "limit") {
          return await failQuestion(run, result.reason);
        }
        if (result.kind === "useless") break;
        if (result.kind === "text") {
          if (!result.text) break;
          return await storeReply(run, result.text, result.messages);
        }
        messages = result.messages;
      }
    }
    await failQuestion(run, replyStopped.text);
  } catch (error) {
    console.error("The answer to a question failed:", error);
    await failQuestion(run, replyStopped.text);
  }
}

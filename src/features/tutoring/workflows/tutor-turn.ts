import {
  failReply,
  replyStep,
  type Turn,
} from "@/features/tutoring/workflows/turn-steps";

/** How many calls one reply may take, with a tool's result between them. */
const MAX_STEPS = 6;

/**
 * The tutor's reply to what the Student just sent: calls the model until it
 * answers without a tool. It works on the turn it was started for and
 * changes nothing when a later one has begun.
 */
export async function tutorTurn(
  sessionId: string,
  turn: number,
): Promise<void> {
  "use workflow";
  const run: Turn = { sessionId, turn };
  try {
    for (let step = 1; step <= MAX_STEPS; step++) {
      if ((await replyStep(run, step === MAX_STEPS)) === "done") return;
    }
  } catch (error) {
    console.error("The tutor's reply failed:", error);
    await failReply(run);
  }
}

import "server-only";
import type { StepResult, ToolSet } from "ai";
import {
  openPages,
  searchPassages,
  type Passage,
} from "@/features/tutoring/domain/passages";
import { callFits } from "@/lib/ai/call-timeout";
import { PYTHON_LIMIT_MS, runPython } from "@/lib/python/run-python";

/**
 * Runs the tools a call asked for. The AI SDK has already answered a call it
 * could not read, and a call must not have two results. Python runs only while
 * the step that began at `stepStartedAt` has time for it.
 */
export async function toolResults(
  reply: StepResult<ToolSet>,
  loadPassages: () => Promise<Passage[]>,
  stepStartedAt: number,
  { withSolutions = false } = {},
) {
  const answered = new Set(
    reply.response.messages.flatMap(({ role, content }) =>
      role === "tool"
        ? content.flatMap((part) =>
            part.type === "tool-result" ? [part.toolCallId] : [],
          )
        : [],
    ),
  );
  let passages: Passage[] | undefined;
  const materials = async () => (passages ??= await loadPassages());
  const results = [];
  for (const { toolCallId, toolName, input } of reply.toolCalls) {
    if (answered.has(toolCallId)) continue;
    let value: string;
    switch (toolName) {
      case "python":
        value = callFits(stepStartedAt, PYTHON_LIMIT_MS)
          ? (await runPython((input as { code: string }).code)).text
          : "Not run: there was no time left for it. Ask for it again, in one call.";
        break;
      case "open":
        value = openPages(
          await materials(),
          input as { document: string; from: number; to: number },
          { withSolutions },
        );
        break;
      case "search":
        value = searchPassages(
          await materials(),
          (input as { words: string }).words,
        );
        break;
      default:
        value = `There is no tool "${toolName}".`;
    }
    results.push({
      type: "tool-result" as const,
      toolCallId,
      toolName,
      output: { type: "text" as const, value },
    });
  }
  return results;
}

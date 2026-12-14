import { expect, test } from "vitest";
import { historyForModel } from "./history";
import type { BriefUIMessage } from "@/features/brief/types";

test("a history with earlier tool calls reaches the model without them", () => {
  const messages = [
    { id: "1", role: "user", parts: [{ type: "text", text: "Hi" }] },
    {
      id: "2",
      role: "assistant",
      parts: [
        {
          type: "tool-saveBrief",
          toolCallId: "c1",
          state: "output-available",
          input: { examIds: ["invented-id"] },
          output: "Saved.",
        },
        { type: "text", text: "Got it." },
      ],
    },
    {
      id: "3",
      role: "assistant",
      parts: [
        {
          type: "tool-addNote",
          toolCallId: "c2",
          state: "output-available",
          input: { text: "x" },
          output: "Saved.",
        },
      ],
    },
  ] as BriefUIMessage[];

  const history = historyForModel(messages);

  expect(JSON.stringify(history)).not.toContain("invented-id");
  expect(history.map(({ id }) => id)).toEqual(["1", "2"]);
});

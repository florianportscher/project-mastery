import { type ArchivedCall, asJson } from "./archive-bundle";

/** One part of an archived call's message, in OpenTelemetry's gen_ai shape. */
export type GenAiPart = {
  type: string;
  id?: string;
  content?: unknown;
  name?: string;
  arguments?: unknown;
  response?: unknown;
};
export type GenAiMessage = {
  role: string;
  content?: unknown;
  parts?: GenAiPart[];
};

/** A call's input as archived: its messages, the system prompt first, and its tools. */
export function inputOf(c: ArchivedCall): {
  messages: GenAiMessage[];
  tools: unknown[];
} {
  const input = asJson(c.input) as
    GenAiMessage[] | { messages?: GenAiMessage[]; tools?: unknown[] };
  return Array.isArray(input)
    ? { messages: input, tools: [] }
    : { messages: input?.messages ?? [], tools: input?.tools ?? [] };
}

export const partsOf = (m: GenAiMessage): GenAiPart[] =>
  m.parts ?? [{ type: "text", content: m.content }];

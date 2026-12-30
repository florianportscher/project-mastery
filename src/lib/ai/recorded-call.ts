import type { Json } from "@/lib/supabase/database.types";

/**
 * Reads what `ai_call_contents` holds of a call. The developer view, the
 * explanation of a run and the agent CLI share it, so it has no I/O.
 */

type JsonObject = { [key: string]: Json | undefined };

/** A piece of what a call was sent or answered, ready to show. */
export type ContentPart =
  | { kind: "text"; text: string }
  | { kind: "file"; mediaType: string; bytes: number | null }
  /** Structured output, or anything without a form of its own. */
  | { kind: "value"; value: Json }
  /** The model's reasoning, where the provider lets us read it. */
  | { kind: "reasoning"; text: string }
  /** The start of an answer that broke off or is no valid JSON. */
  | { kind: "broken"; text: string };

export type SentMessage = { role: string; parts: ContentPart[] };

const isObject = (value: Json | undefined): value is JsonObject =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const items = (value: Json | undefined): Json[] =>
  Array.isArray(value) ? value : [];

/** The stored messages of a call; a plain `prompt` is one user message. */
export function sentMessages(request: Json): SentMessage[] {
  if (!isObject(request)) return [];
  const stored = [
    ...(typeof request.prompt === "string"
      ? [{ role: "user", content: request.prompt }]
      : items(request.prompt)),
    ...items(request.messages),
  ];
  return stored.filter(isObject).map(({ role, content }) => ({
    role: typeof role === "string" ? role : "unknown",
    parts:
      typeof content === "string"
        ? [{ kind: "text", text: content }]
        : items(content).map(sentPart),
  }));
}

function sentPart(part: Json): ContentPart {
  if (isObject(part)) {
    if (part.type === "text" && typeof part.text === "string") {
      return { kind: "text", text: part.text };
    }
    if (part.type === "file" || part.type === "image") {
      const data = part.data ?? part.image;
      return {
        kind: "file",
        mediaType: typeof part.mediaType === "string" ? part.mediaType : "file",
        bytes:
          isObject(data) && typeof data.bytes === "number" ? data.bytes : null,
      };
    }
  }
  return { kind: "value", value: part };
}

/**
 * The parts of a call's answer in order. With `structured`, its text is
 * parsed as the JSON it should be. A call that broke off has stored only the
 * text and reasoning that had arrived.
 */
export function answerParts(
  response: Json | null,
  { structured }: { structured: boolean },
): ContentPart[] {
  if (!isObject(response)) return [];
  if (!Array.isArray(response.steps)) {
    const { reasoning, text } = response;
    return [
      ...(typeof reasoning === "string" && reasoning
        ? [{ kind: "reasoning" as const, text: reasoning }]
        : []),
      ...(typeof text === "string" && text
        ? [{ kind: "broken" as const, text }]
        : []),
    ];
  }
  return response.steps
    .flatMap((step) => (isObject(step) ? items(step.content) : []))
    .map((part) => {
      if (isObject(part) && typeof part.text === "string") {
        if (part.type === "reasoning") {
          return { kind: "reasoning", text: part.text };
        }
        if (part.type === "text") {
          return structured
            ? structuredPart(part.text)
            : { kind: "text", text: part.text };
        }
      }
      return { kind: "value", value: part };
    });
}

function structuredPart(text: string): ContentPart {
  try {
    return { kind: "value", value: JSON.parse(text) as Json };
  } catch {
    return { kind: "broken", text };
  }
}

/**
 * Whether a call asked for structured output, and its instructions, which
 * hold no course content.
 */
export function requestSettings(request: Json) {
  if (!isObject(request)) return { structured: false, instructions: null };
  return {
    structured: isObject(request.outputSchema),
    instructions:
      typeof request.instructions === "string" ? request.instructions : null,
  };
}

/** A call with what it was sent and answered, for the explanation of its run. */
export type RecordedCall = {
  id: string;
  task: string;
  /** All text it was sent, without its instructions. */
  sent: string;
  /** Its answer: structured output as JSON, else text. Null when unusable. */
  answer: Json | null;
};

export function recordedCall(
  call: { id: string; task: string; failure: string | null },
  contents: { request: Json; response: Json | null } | undefined,
): RecordedCall {
  const { id, task, failure } = call;
  if (!contents) return { id, task, sent: "", answer: null };
  const { request, response } = contents;
  const last = answerParts(response, requestSettings(request)).findLast(
    ({ kind }) => kind === "value" || kind === "text",
  );
  const answer =
    last?.kind === "value"
      ? last.value
      : last?.kind === "text"
        ? last.text
        : null;
  return {
    id,
    task,
    sent: sentMessages(request)
      .flatMap(({ parts }) => parts)
      .flatMap((part) => (part.kind === "text" ? part.text : []))
      .join("\n\n"),
    answer: failure === null ? answer : null,
  };
}

/**
 * The columns of a line that our prompts write as `a3 | title | question`. A
 * bar inside brackets, as in P(A | B), belongs to the text.
 */
export function sentColumns(line: string): string[] {
  const columns = [""];
  let depth = 0;
  for (const part of line.split(/( \| )/)) {
    if (part === " | " && depth <= 0) {
      columns.push("");
      depth = 0;
      continue;
    }
    columns.push(columns.pop()! + part);
    depth +=
      (part.match(/[([{]/g)?.length ?? 0) -
      (part.match(/[)\]}]/g)?.length ?? 0);
  }
  // A bracket that is never closed: the bars after it are columns after all.
  return depth > 0 ? line.split(" | ") : columns;
}

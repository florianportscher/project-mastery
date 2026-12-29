import type { Json } from "@/lib/supabase/database.types";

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

const unitLabel = (value: Json): string | null =>
  isObject(value) && typeof value.label === "string" ? value.label : null;

/** A labelled piece of a structured answer, such as a unit of a page. */
export type AnswerItem = { label: string; value: Json; covered: boolean };

/**
 * A structured answer taken apart by what may be read without a click: only
 * items whose label is in `open`, and headings before them. The rest is
 * covered, since any other field can tell what a solution or an old exam
 * holds, and so can the next task's answer, whose fields nobody listed here.
 */
export function splitAnswer(
  value: Json,
  open: ReadonlySet<string>,
): { items: AnswerItem[]; rest: Json | null } {
  if (!isObject(value)) return { items: [], rest: value };
  const items: AnswerItem[] = [];
  const rest: JsonObject = {};
  for (const [key, field] of Object.entries(value)) {
    const isLabelled =
      Array.isArray(field) &&
      field.length > 0 &&
      field.every((item) => unitLabel(item) !== null);
    if (!isLabelled) {
      rest[key] = field;
      continue;
    }
    // From the end: a heading goes with what follows it.
    let covered = true;
    const list = field.toReversed().map((item): AnswerItem => {
      const label = unitLabel(item) ?? "";
      if (label !== "heading") covered = !open.has(label);
      return { label, value: item, covered };
    });
    items.push(...list.toReversed());
  }
  return { items, rest: Object.keys(rest).length > 0 ? rest : null };
}

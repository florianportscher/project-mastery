/**
 * Cuts what a model call was sent into parts a person can read, and says
 * where each comes from: the fixed instructions, the Materials, what the AI
 * wrote before, the Student. Pure functions of a traced input.
 */

/** Where a part of a prompt comes from. */
export type Origin =
  "instructions" | "code" | "materials" | "map" | "ai" | "student" | "other";

export type PromptPart = {
  origin: Origin;
  title: string;
  text: string;
  /** Images sent at this place, by their id in Langfuse. */
  images: string[];
};

/** The part that says why a task is prepared again. */
export const REDONE_TITLE = "Why the last draft was not used";

type SectionOrigins = Record<string, Origin>;

/**
 * The headings code writes into each tutoring prompt, with the origin of the
 * text below them. A heading not listed here stays part of the text above
 * it, so a chapter's own headings don't cut it up. A test compares the list
 * with the prompts in `chapters/ai` and `tasks/ai`.
 */
export const PROMPT_SECTIONS: Record<string, SectionOrigins> = {
  chapter: {
    "The KCs to teach, in this order": "map",
    "The pages": "materials",
    "The Exercises that test them": "materials",
    "What is known about the Student": "student",
    "Your earlier version of the chapter": "ai",
  },
  check: {},
  fix: { "The pages": "materials", "The chapter": "ai", "The mistakes": "ai" },
  ask: {
    "The pages": "materials",
    "The chapter": "ai",
    "The marked passage": "student",
    "The question": "student",
  },
  graph: {
    "The boxes": "map",
    "Prerequisites in the map": "map",
    "New or changed groups": "student",
    "New or changed arrows": "student",
    "Arrows compared before": "student",
    "The chapters": "ai",
  },
  "own-start": {
    "The KCs": "map",
    "The passages": "materials",
    "The question": "student",
    "The photo": "student",
  },
  "quick-questions": {
    "The next KCs": "map",
    "The basics they build on": "map",
  },
  tasks: {
    "The KCs": "map",
    "The pages they come from": "materials",
    Job: "code",
    "The spot that needed help": "student",
    "The Student's exercise": "student",
    "The Exercise": "materials",
    "Its printed solution": "materials",
    "The pictures on its pages": "materials",
    "The model Exercise": "materials",
    "Earlier tasks on these KCs": "ai",
    [REDONE_TITLE]: "code",
    "Last round": "code",
  },
  solve: {
    "The task": "ai",
    "Its pictures": "materials",
    "The final results to give": "code",
  },
  feedback: {
    "The task": "ai",
    "Its pictures": "materials",
    "The solution in steps": "ai",
    "The worked solution": "ai",
    "The final results": "code",
    Prerequisites: "map",
    "The earlier answer": "student",
    "Its judgement": "ai",
    "The answer": "student",
  },
  help: {
    "The task": "ai",
    "Its pictures": "materials",
    "The solution in steps": "ai",
    "The worked solution": "ai",
    "What the Student has written so far": "student",
    "The help before": "ai",
    "The side question": "student",
    "The Student asks for a hint": "student",
  },
};

/** Text blocks that open with a plain label instead of a heading. */
const LABELS: Record<string, SectionOrigins> = {
  check: { "More pages, as text": "materials", "The chapter": "ai" },
};

/** Where a call's images come from; the Materials unless listed. */
const IMAGE_ORIGINS: Record<string, Origin> = {
  feedback: "student",
  "own-start": "student",
};

const part = (
  origin: Origin,
  title: string,
  text: string,
  images: string[] = [],
): PromptPart => ({ origin, title, text: text.trim(), images });

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The value a traced JSON string holds; other text as it is. */
export function parsed(value: unknown): unknown {
  if (typeof value !== "string" || !/^\s*[[{]/.test(value)) return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

const asText = (value: unknown): string =>
  typeof value === "string"
    ? value
    : value == null
      ? ""
      : JSON.stringify(value, null, 2);

/** The origin of a heading's text, if code wrote this heading. */
function originOf(title: string, sections: SectionOrigins): Origin | null {
  for (const [known, origin] of Object.entries(sections)) {
    if (title === known) return origin;
    // "Job 2: a new task" and "The answer, corrected".
    if (title.startsWith(known) && /^( \d+:|,)/.test(title.slice(known.length)))
      return origin;
  }
  return null;
}

/** One block of prompt text, cut at the headings code wrote. */
function sectionParts(call: string, text: string): PromptPart[] {
  const sections = PROMPT_SECTIONS[call];
  if (!sections) return [part("other", "Message", text)];
  for (const [label, origin] of Object.entries(LABELS[call] ?? {}))
    if (text.startsWith(`${label}:`))
      return [part(origin, label, text.slice(label.length + 1))];
  const parts: PromptPart[] = [];
  let current = part("code", "Settings", "");
  const lines: string[] = [];
  const close = () => {
    current.text = lines.splice(0).join("\n").trim();
    if (current.text || current.title !== "Settings") parts.push(current);
  };
  for (const line of text.split("\n")) {
    const title = /^#{2,3} (.+)$/.exec(line)?.[1];
    const origin = title ? originOf(title, sections) : null;
    if (title && origin) {
      close();
      current = part(origin, title, "");
    } else lines.push(line);
  }
  close();
  return parts;
}

const MEDIA = /\|id=([\w-]+)\|/;

/** The messages of a traced input, the system prompt first. */
function messagesOf(input: unknown): Record<string, unknown>[] {
  const value = parsed(input);
  const list = isRecord(value) ? value.messages : value;
  return Array.isArray(list) ? list.filter(isRecord) : [];
}

const blocksOf = (message: Record<string, unknown>) =>
  Array.isArray(message.parts)
    ? message.parts.filter(isRecord)
    : [{ type: "text", content: message.content }];

/** Everything a call was sent, in the order it was sent. */
export function promptParts(call: string, input: unknown): PromptPart[] {
  const messages = messagesOf(input);
  if (messages.length === 0)
    return input == null ? [] : [part("other", "Input", asText(parsed(input)))];
  const parts: PromptPart[] = [];
  for (const message of messages) {
    if (message.role === "system") {
      parts.push(
        part("instructions", "System prompt", asText(message.content)),
      );
      continue;
    }
    let images: PromptPart | null = null;
    for (const block of blocksOf(message)) {
      const content = asText(block.content);
      const image = MEDIA.exec(content)?.[1];
      if (block.type !== "text" && image) {
        if (!images) {
          const origin = IMAGE_ORIGINS[call] ?? "materials";
          images = part(
            origin,
            origin === "student" ? "Photos" : "Page images",
            "",
          );
          parts.push(images);
        }
        images.images.push(image);
      } else if (block.type !== "text") {
        parts.push(part("other", String(block.type), asText(block)));
      } else if (/^Page \S+:$/.test(content.trim())) {
        // The label of the image that follows: kept as the part's text.
        if (!images) {
          images = part("materials", "Page images", "");
          parts.push(images);
        }
        images.text = [images.text, content.trim().slice(5, -1)]
          .filter(Boolean)
          .join(", ");
      } else if (message.role === "user") {
        parts.push(...sectionParts(call, content));
      } else {
        parts.push(part("other", `Message (${String(message.role)})`, content));
      }
    }
  }
  return parts;
}

/** What a call answered: its answer, parsed when it is JSON, and its thoughts. */
export function callAnswer(output: unknown): {
  reasoning: string[];
  answer: unknown;
} {
  const value = parsed(output);
  const messages = Array.isArray(value) ? value.filter(isRecord) : [];
  if (messages.length === 0) return { reasoning: [], answer: value ?? null };
  const blocks = messages.flatMap(blocksOf);
  const reasoning = blocks
    .filter((b) => b.type === "reasoning")
    .map((b) => asText(b.content).trim())
    .filter(Boolean);
  const text = blocks
    .filter((b) => b.type === "text")
    .map((b) => asText(b.content))
    .join("");
  const rest = blocks.filter(
    (b) => b.type !== "text" && b.type !== "reasoning",
  );
  return {
    reasoning,
    answer: rest.length > 0 ? [text, ...rest] : parsed(text),
  };
}

import "server-only";
import { z } from "zod";
import {
  chapterSettings,
  checkSchema,
  checkSettings,
  fixSchema,
  fixSettings,
} from "@/features/chapters/server";
import { PROMPT_SECTIONS } from "@/features/dev-inspector/domain/prompt-parts";
import type {
  CallDescription,
  TutoringCall,
} from "@/features/dev-inspector/domain/tutoring-system";
import { modelIdFor } from "@/lib/ai/models";

/** A small sample input, so each prompt shows its shape. */
const PAGE = {
  ref: "M1#3",
  materialName: "Lecture 1",
  page: 3,
  text: "**Mean.** The sum of the values divided by their number.",
  pictures: [],
};
const NUMBERED = "[1] The mean of 2 and 4 is 3 ([p. 3](M1#3)).";

/** What every call's settings have in common, as the developer area reads them. */
type Settings = {
  reasoning?: string;
  instructions?: string;
  tools?: Record<string, unknown>;
  prompt?: string;
  messages?: Array<{
    content: string | Array<{ type: string; text?: string }>;
  }>;
};

const SETTINGS: Record<
  TutoringCall,
  { settings: () => Settings; schema: z.ZodType | null }
> = {
  chapter: {
    settings: () =>
      chapterSettings({
        language: "English",
        kcs: [{ name: "Mean", description: "Work out the mean of values." }],
        pages: [PAGE],
        exercises: [
          { statement: "Find the mean of 1, 5 and 6.", oldExam: true },
        ],
        student: ["Says this is new to them."],
      }),
    schema: null,
  },
  check: {
    settings: () =>
      checkSettings({ numbered: NUMBERED, images: [], morePages: "…" }),
    schema: checkSchema,
  },
  fix: {
    settings: () =>
      fixSettings({
        numbered: NUMBERED,
        pages: "…",
        mistakes: ["Paragraph 1 (page): …"],
      }),
    schema: fixSchema,
  },
};

/** The text a call's settings send besides the instructions. */
function promptOf(settings: Settings): string {
  if (settings.prompt !== undefined) return settings.prompt;
  return (settings.messages ?? [])
    .flatMap((message) =>
      typeof message.content === "string"
        ? [message.content]
        : message.content.flatMap((part) => (part.text ? [part.text] : [])),
    )
    .join("\n\n");
}

/** Each call as its settings are today: nothing is copied. */
export function describeCalls(
  names: readonly TutoringCall[],
): CallDescription[] {
  return names.map((name) => {
    const { settings, schema } = SETTINGS[name];
    const built = settings();
    return {
      name,
      model: modelIdFor("tutoring"),
      reasoning: built.reasoning ?? "default",
      tools: Object.keys(built.tools ?? {}),
      instructions: built.instructions ?? "",
      sections: Object.entries(PROMPT_SECTIONS[name] ?? {}).map(
        ([title, origin]) => ({ title, origin }),
      ),
      samplePrompt: promptOf(built),
      answerForm: schema ? z.toJSONSchema(schema) : null,
    };
  });
}

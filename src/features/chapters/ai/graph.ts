import "server-only";
import { Output } from "ai";
import { z } from "zod";
import { aiTask } from "@/lib/ai/models";

export type GraphCallInput = {
  /** The Course language, an English name such as German. */
  language: string;
  /** The boxes the call may name, with their short ids such as B1. */
  boxes: Array<{
    ref: string;
    name: string;
    description: string;
    topics: string[];
  }>;
  /** Prerequisites between these boxes: learn `from` before `to`. */
  prerequisites: Array<{ from: string; to: string }>;
  /** The groups that are new or changed, with their boxes. */
  groups: Array<{ name: string; boxes: string[] }>;
  /** The arrows that are new or changed, with their short ids such as A1. */
  arrows: Array<{ ref: string; from: string; to: string; text: string }>;
  /** Arrows between these boxes that were compared before. */
  otherArrows: Array<{ from: string; to: string; text: string }>;
  /** The texts of the chapters that teach these boxes. */
  chapters: string[];
};

/** The answer. Ids are plain strings: code drops those that name nothing. */
export const graphCallSchema = z.object({
  wrong: z
    .array(
      z.object({
        arrow: z.string().describe("The arrow's id, such as A1."),
        reason: z
          .string()
          .describe("Why it contradicts the map or a chapter, briefly."),
      }),
    )
    .describe("The new arrows that are wrong; often none."),
  missing: z
    .array(
      z.object({
        from: z.string().describe("A box id, such as B1."),
        to: z.string().describe("A box id, such as B2."),
        text: z.string().describe("What the connection means."),
      }),
    )
    .describe("At most two important connections that are missing."),
});

const GRAPH_INSTRUCTIONS = `A Student builds a concept graph of their Course from memory: boxes for ideas, named groups, and arrows with what each connection means. You get the part they added or changed since the last comparison, the boxes it touches, the Topics and Prerequisites of these boxes from the Knowledge map, and the chapters that taught them.

- **wrong**: the new arrows that contradict the map or a chapter, each with a short reason the Student can act on. Often several graphs are right: an arrow is wrong only if map or chapter say otherwise, not because you would have drawn it differently. An arrow without text is not wrong for that. A grouping is never wrong.
- **missing**: at most two connections between the given boxes that are important for the big picture and that no arrow draws yet, each with what it means. Return none when nothing important is missing.

Write the reasons and meanings in the Course language, in the terms of the chapters. Name boxes and arrows only by the ids given.`;

const line = (items: string[], empty: string) =>
  items.length > 0 ? items.join("\n") : empty;

/**
 * Call settings for the `graph` call, which compares what the Student added
 * to their graph with the map and the chapters:
 *
 *   streamText({ ...graphSettings(input) })
 */
export function graphSettings(input: GraphCallInput) {
  return {
    ...aiTask("tutoring"),
    reasoning: "medium" as const,
    instructions: GRAPH_INSTRUCTIONS,
    output: Output.object({ schema: graphCallSchema }),
    prompt: [
      `Course language: ${input.language}`,
      `## The boxes\n\n${line(
        input.boxes.map(
          (box) =>
            `${box.ref}: ${box.name}. ${box.description}${box.topics.length > 0 ? ` Topics: ${box.topics.join("; ")}.` : ""}`,
        ),
        "None.",
      )}`,
      `## Prerequisites in the map\n\n${line(
        input.prerequisites.map((p) => `${p.from} is learned before ${p.to}`),
        "None between these boxes.",
      )}`,
      `## New or changed groups\n\n${line(
        input.groups.map(
          (g) => `"${g.name}": ${g.boxes.join(", ") || "empty"}`,
        ),
        "None.",
      )}`,
      `## New or changed arrows\n\n${line(
        input.arrows.map(
          (a) =>
            `${a.ref}: ${a.from} → ${a.to}: ${a.text.trim() || "(no text)"}`,
        ),
        "None.",
      )}`,
      `## Arrows compared before\n\n${line(
        input.otherArrows.map(
          (a) => `${a.from} → ${a.to}: ${a.text.trim() || "(no text)"}`,
        ),
        "None.",
      )}`,
      `## The chapters\n\n${input.chapters.join("\n\n---\n\n") || "None."}`,
    ].join("\n\n"),
  };
}

import "server-only";
import { Output } from "ai";
import { z } from "zod";
import { WEIGHTS } from "@/features/tutoring/domain/course-map";
import { aiTask } from "@/lib/ai/models";

/** An id out of `ids`. The model sees the list; code drops unknown ones. */
const idOf = (ids: readonly string[]) =>
  z.string().meta(ids.length > 0 ? { enum: [...ids] } : {});

const PART_INSTRUCTIONS = `You prepare a part of a university course for a private tutor. You get a list of what this part of the material contains: sections with their topics, tasks with their points, facts about the exam. Every entry has an id such as S3 or T7. You turn it into topics.

A topic answers one question and gives one ability that a student needs, with at most three new ideas, small enough to be learned in one sitting of 20 to 40 minutes. Several sections about the same idea become one topic. A section with two different abilities becomes two topics. Two ideas that students confuse stay two topics, or one topic whose question is the difference.

The order is the order of understanding: a topic comes after everything that its explanations and its usual tasks use.

Every section and every task that teaches or tests something has a place. Use ids only in "sections" and "tasks". Never describe a task's story, numbers or special question: whoever reads this map mustn't be able to rebuild it. Write in the language of the material.`;

export const partSchema = (sectionIds: string[], taskIds: string[]) =>
  z.object({
    topics: z.array(
      z.object({
        title: z.string(),
        question: z
          .string()
          .describe(
            "The question this topic answers, in plain words that somebody who hasn't learned it understands.",
          ),
        ability: z
          .string()
          .describe(
            "What the student can do afterwards, one sentence: the method with its condition.",
          ),
        buildsOn: z
          .string()
          .describe(
            'Titles of the topics it needs, from here or, if you know them, from other parts; "assumed: ..." for prior knowledge the course doesn\'t teach. Empty if nothing.',
          ),
        confusedWith: z
          .string()
          .describe(
            "The similar idea and the difference in one line, or empty.",
          ),
        sections: z
          .array(idOf(sectionIds))
          .describe(
            "Ids of its sections, also of printed solutions that belong to it.",
          ),
        tasks: z
          .array(idOf(taskIds))
          .describe(
            "Ids of the tasks that need it. A task that needs several topics stands under each.",
          ),
        examPoints: z
          .number()
          .describe(
            "The points of the parts of old exams that need it, added up, or 0.",
          ),
        announced: z
          .string()
          .describe("Announced shares or learning goals about it, or empty."),
      }),
    ),
  });

export function mapPartCallSettings(
  sectionIds: string[] = [],
  taskIds: string[] = [],
) {
  return {
    ...aiTask("map_part"),
    reasoning: "high" as const,
    maxOutputTokens: 32_000,
    instructions: PART_INSTRUCTIONS,
    output: Output.object({ schema: partSchema(sectionIds, taskIds) }),
  };
}

const JOIN_INSTRUCTIONS = `Several people each mapped a part of the same university course into topics. You make one course of it. You get one line per topic: a key such as a3, the title, its question, what it builds on, and its exam points; and all facts about the exam.

- Topics that teach the same ability become one: the first key stays, the others are merged into it.
- The order is the order of understanding, not of the documents: a topic comes after everything it builds on. Material that only repeats or practises comes with its topic.
- Each topic gets a weight for the exam. Weights only help if they separate: about a third high, a third medium, a third low. They come from the points, and from what the course announces; one old exam is only a sample. Without either, judge by what other topics build on.`;

export const joinSchema = (keys: string[]) =>
  z.object({
    course: z
      .string()
      .describe(
        "Three to eight lines, in the language of the material: what the course is about in one sentence; whether its tasks mainly calculate, explain concepts or argue a case; all facts about the exam (the date of an old exam is not the date of the coming one); what the course takes for granted. No story, number or question of an old exam task.",
      ),
    order: z
      .array(
        z.object({
          keys: z
            .array(idOf(keys))
            .describe("The topic's key, then the keys merged into it."),
          weight: z.enum(WEIGHTS),
          buildsOn: z
            .array(idOf(keys))
            .describe("Keys of the topics it needs, or empty."),
        }),
      )
      .describe("Every topic, in the final order."),
  });

export function mapJoinCallSettings(keys: string[] = []) {
  return {
    ...aiTask("map_join"),
    // 312 topics took 17,000 to over 23,000 tokens of reasoning before the
    // answer. How many it merges varies: 72, then 190 were left.
    reasoning: "high" as const,
    maxOutputTokens: 56_000,
    instructions: JOIN_INSTRUCTIONS,
    output: Output.object({ schema: joinSchema(keys) }),
  };
}

const GAPS_INSTRUCTIONS = `You prepared the map of a university course, and a program found sections and tasks that have no place in it. You get the map and these entries. Name for each entry the topics it belongs to. An entry that belongs to none because it holds nothing to learn gets an empty list.`;

export const gapsSchema = (entryIds: string[], topicIds: string[]) =>
  z.object({
    places: z.array(
      z.object({
        entry: idOf(entryIds),
        topics: z.array(idOf(topicIds)),
      }),
    ),
  });

export function mapGapsCallSettings(
  entryIds: string[] = [],
  topicIds: string[] = [],
) {
  return {
    ...aiTask("map_gaps"),
    reasoning: "medium" as const,
    maxOutputTokens: 24_000,
    instructions: GAPS_INSTRUCTIONS,
    output: Output.object({ schema: gapsSchema(entryIds, topicIds) }),
  };
}

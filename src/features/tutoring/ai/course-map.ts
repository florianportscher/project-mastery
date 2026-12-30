import "server-only";
import { Output } from "ai";
import { z } from "zod";
import { MOST_SECTIONS, WEIGHTS } from "@/features/tutoring/domain/course-map";
import { aiTask } from "@/lib/ai/models";

/** An id out of `ids`. The model sees the list; code drops unknown ones. */
const idOf = (ids: readonly string[]) =>
  z.string().meta(ids.length > 0 ? { enum: [...ids] } : {});

const TITLE = z.string().describe("Short, as in a table of contents.");
const QUESTION =
  "The question this topic answers, in plain words that somebody who hasn't learned it understands.";
const ABILITY =
  "What the student can do afterwards, in one or two sentences of at most 60 words. It names every method, rule and term of its sections, with the condition for using a method. No explanations, formulas, numbers or examples: the tutor reads those in the sections.";
const CONFUSED = "The similar idea and the difference in one line, or empty.";

const PART_INSTRUCTIONS = `You prepare a part of a university course for a private tutor. You get a list of what this part of the material contains: its sections with the ideas in them. You turn it into topics.

A topic is one sitting of 30 to 45 minutes: one question, one ability, and everything that is learned for it. An idea, its formula, its worked example, its special cases and its limits are one topic, also when each has a page of its own. Two ideas that students confuse belong into one topic whose question is the difference, unless each fills a sitting. History, motivation and outlooks take one or two topics together, however many pages they have. A summary, a recap or a self-test is no topic: its section belongs to the topic it repeats.

You get the most topics this part may have. The student has one semester for the whole course, so more topics would not be learned. Group what belongs together until it fits, and leave nothing out: the tutor knows of an idea only if the ability of a topic names it.

The order is the order of understanding: a topic comes after everything that its explanations use. Every section that teaches something has a place. Use ids only in "sections". Write in the language of the material.`;

export const partSchema = (sectionIds: string[]) =>
  z.object({
    topics: z.array(
      z.object({
        title: TITLE,
        question: z.string().describe(QUESTION),
        ability: z.string().describe(ABILITY),
        buildsOn: z
          .string()
          .describe(
            'Titles of the topics it needs, exactly as given and separated by semicolons, from here or, if you know them, from other parts; "assumed: ..." for prior knowledge the course doesn\'t teach. Empty if nothing.',
          ),
        confusedWith: z.string().describe(CONFUSED),
        sections: z.array(idOf(sectionIds)).describe("Ids of its sections."),
      }),
    ),
  });

export function mapPartCallSettings(sectionIds: string[] = []) {
  return {
    ...aiTask("map_part"),
    reasoning: "high" as const,
    maxOutputTokens: 32_000,
    instructions: PART_INSTRUCTIONS,
    output: Output.object({ schema: partSchema(sectionIds) }),
  };
}

const JOIN_INSTRUCTIONS = `Several people each mapped a part of the same university course into topics. You make one course of it. You get all facts about the exam, the most topics the course may have, and one line per topic: a key such as a3, the title, its question, the ability it gives, what it is confused with, what it builds on and how many sections it has.

- Topics that teach the same ability become one, wherever they stand: courses introduce an idea, use it again and repeat it. If there are still too many, join neighbours that are learned together. A merged topic still has to fit into one sitting, which is at most ${MOST_SECTIONS} sections together: a large subject that two parts treat stays two topics with different questions.
- An introduction stays early. Don't merge it with a later look back or outlook that needs the topics in between, because the merged topic would come after topics that need its first half. The look back joins a topic near it.
- Write the texts of a merged topic anew, so that they cover all topics in it. The tutor knows of an idea only if the ability names it: a method, rule or term that you leave out is lost. A topic that stays alone keeps its texts; leave them empty.
- The order is the order of understanding, not of the documents: a topic comes after everything it builds on.
- Each topic gets a weight: how much the exam and the later topics depend on it. Weights only help if they separate: about a third high, a third medium, a third low.`;

const orEmpty = (text: string) => `Of a merged topic, else empty. ${text}`;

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
            .describe("The topic's key, or the keys of all merged into it."),
          title: z.string().describe(orEmpty("Short.")),
          question: z.string().describe(orEmpty(QUESTION)),
          ability: z.string().describe(orEmpty(ABILITY)),
          confusedWith: z.string().describe(orEmpty(CONFUSED)),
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
    // answer.
    reasoning: "high" as const,
    maxOutputTokens: 56_000,
    instructions: JOIN_INSTRUCTIONS,
    output: Output.object({ schema: joinSchema(keys) }),
  };
}

/** Not an empty text: a provider may refuse one among the values. */
const NONE = "none";

const TASKS_INSTRUCTIONS = `You get the finished list of topics of a university course, and questions from its exercises and old exams, each with an id such as T4.2. You say which topic each question tests.

- "main" is the topic you would send a student to who can't answer this question: the one whose ability answers it. Judge each question by itself. The questions of one task often belong to different topics, above all where a task collects short questions from the whole course.
- "also" are other topics whose ability the answer really uses, at most two. What every student knows by then doesn't count.
- If no topic's ability answers the question, give "none" as "main" and what is missing as a short topic title in "missing", the same title for questions about the same thing. This is common: old exams ask about chapters whose material isn't there yet. A topic doesn't answer the question when it only mentions the idea in an overview, or only teaches a tool that the asked method uses.
- A question that only points to a file, such as a notebook, belongs to the topic that its task or sheet practises most.

An id such as S12 is a printed solution. Its "main" is the topic it helps most with.

Give one line for every id.`;

export const tasksSchema = (ids: string[], topicIds: string[]) =>
  z.object({
    questions: z.array(
      z.object({
        id: idOf(ids),
        main: idOf([...topicIds, NONE]),
        also: z.array(idOf(topicIds)),
        missing: z.string().describe('Only if "main" is none, else empty.'),
      }),
    ),
  });

export function mapTasksCallSettings(
  ids: string[] = [],
  topicIds: string[] = [],
) {
  return {
    ...aiTask("map_tasks"),
    reasoning: "medium" as const,
    maxOutputTokens: 24_000,
    instructions: TASKS_INSTRUCTIONS,
    output: Output.object({ schema: tasksSchema(ids, topicIds) }),
  };
}

const GAPS_INSTRUCTIONS = `You prepared the map of a university course. A program found what has no place in it: sections of the material, and questions of exercises and old exams that no topic answers. You get the map and these entries. You also get the other questions of the same tasks, each with the topic it has now.

- Sections go into "places", each with the topics it belongs to. One that holds nothing to learn gets an empty list. The tutor knows of an idea only if the ability of a topic names it: for each topic that gets a section, write its ability anew in "abilities", with everything it named before and the ideas of the section. Sections that fit no topic get a new one.
- Questions that no topic answers get new topics. Their material mostly isn't there yet, so the tutor knows about these topics only what you write. A topic is one sitting of 30 to 45 minutes: one question, one ability. Questions about the same method belong together, but more than eight are more than one sitting: cut them into topics by what is learned one after another, such as what the problem is, how a method is carried out, and when it is sure to work. The ability names every method, rule and term the questions ask for.
- One of the other questions may be about the same missing chapter. It then got a topic that only mentions the chapter in an overview, or that teaches a tool the asked method uses. Put its id under your new topic too, and it moves there. Leave out the ones whose topic teaches what they ask.
- A question that a topic of the map does answer goes into "places" instead. So does one that only points to a file, such as a notebook: its place is the topics its task or sheet practises, and it never gets a topic of its own.

Every entry without a place stands in "places" or under a new topic.

Never describe a question's story, numbers or special case: whoever reads this map mustn't be able to rebuild it. Write in the language of the map.`;

export const gapsSchema = (
  entryIds: string[],
  topicIds: string[],
  /** Questions that have a topic and may move to a new one. */
  near: string[],
) =>
  z.object({
    places: z.array(
      z.object({
        entry: idOf(entryIds),
        topics: z
          .array(idOf(topicIds))
          .describe("The topic it belongs to first."),
      }),
    ),
    abilities: z
      .array(z.object({ topic: idOf(topicIds), ability: z.string() }))
      .describe(`Of each topic that gets a section, else empty. ${ABILITY}`),
    topics: z
      .array(
        z.object({
          title: TITLE,
          question: z.string().describe(QUESTION),
          ability: z.string().describe(ABILITY),
          confusedWith: z.string().describe(CONFUSED),
          buildsOn: z
            .array(idOf(topicIds))
            .describe("Topics of the map that it needs, or empty."),
          entries: z
            .array(idOf([...entryIds, ...near]))
            .describe("The questions and sections it is made for."),
        }),
      )
      .describe("New topics, in the order to learn them, or empty."),
  });

export function mapGapsCallSettings(
  entryIds: string[] = [],
  topicIds: string[] = [],
  near: string[] = [],
) {
  return {
    ...aiTask("map_gaps"),
    reasoning: "medium" as const,
    maxOutputTokens: 24_000,
    instructions: GAPS_INSTRUCTIONS,
    output: Output.object({ schema: gapsSchema(entryIds, topicIds, near) }),
  };
}

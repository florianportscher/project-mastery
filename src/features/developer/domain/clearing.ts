/**
 * What a developer can delete of a Course to run a part of the app again.
 * Each step up to `reading` also deletes what the ones before it do. The
 * database function `clear_course_data` knows the same names.
 */
export const CLEARABLE = [
  "learning",
  "plan",
  "topics",
  "preparation",
  "reading",
  "record",
] as const;

export type Clearable = (typeof CLEARABLE)[number];

/** What there is of a Course, as far as it can be cleared. */
export type StoredData = {
  /** Names in the Course's memory, such as `map.json`. */
  files: string[];
  prepared: boolean;
  briefed: boolean;
  /** Whether a topic was begun. */
  learned: boolean;
  /** Whether a Material was read, or its reading failed. */
  read: boolean;
};

export const CLEAR_TEXT: Record<
  Clearable,
  { title: string; description: string }
> = {
  learning: {
    title: "Learning",
    description:
      "The chapters, the tasks with their answers and how far each topic is. The plan stays.",
  },
  plan: {
    title: "Plan and briefing",
    description:
      "The conversation about the plan, the plan itself and what was learned with it. The topics stay.",
  },
  topics: {
    title: "Topics",
    description:
      "The topics, the plan and what was learned. Preparing again makes new topics from what is stored about each file, which is faster and cheaper.",
  },
  preparation: {
    title: "Whole preparation",
    description:
      "What is stored about each file, the topics, the plan and what was learned. Preparing again asks the AI for everything, as in a new course.",
  },
  reading: {
    title: "Text of the materials",
    description:
      "The whole preparation and what was read from the files. The files stay. Each has to be read again on the materials page, which costs the most.",
  },
  record: {
    title: "Record of AI calls and events",
    description:
      "What the calls were sent and answered, and what happened, in the developer view. What they cost stays and still counts against the limits.",
  },
};

/** Whether there is anything to delete. The record is not looked up. */
export function hasStored(
  what: Clearable,
  { files, prepared, briefed, learned, read }: StoredData,
): boolean {
  const plan = learned || briefed || files.includes("plan.json");
  switch (what) {
    case "learning":
      return learned;
    case "plan":
      return plan;
    case "topics":
      return (
        plan ||
        prepared ||
        files.some((name) => !name.startsWith("answers/outline/"))
      );
    case "preparation":
      return plan || prepared || files.length > 0;
    case "reading":
      return plan || prepared || files.length > 0 || read;
    case "record":
      return true;
  }
}

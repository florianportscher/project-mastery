import {
  oldExams,
  type Entry,
  type Outline,
} from "@/features/tutoring/domain/outline";

/** How much a topic counts in the exam, compared with the others. */
export const WEIGHTS = ["high", "medium", "low"] as const;
type Weight = (typeof WEIGHTS)[number];

/** A topic as one part of the map gives it, before the parts are joined. */
export type DraftTopic = {
  /** a1, a2, … for the first part, b1, … for the second. */
  key: string;
  title: string;
  question: string;
  ability: string;
  /** Titles, also of topics in other parts, and assumed knowledge. */
  buildsOn: string;
  confusedWith: string;
  sections: string[];
  tasks: string[];
  examPoints: number;
  /** Announced shares or learning goals. */
  announced: string;
};

/** The answer of the join: one line per topic, in the order to learn them. */
export type JoinedOrder = {
  course: string;
  order: Array<{ keys: string[]; weight: Weight; buildsOn: string[] }>;
};

export type Topic = {
  /** t1, t2, … in the order to learn them. */
  id: string;
  title: string;
  /** The question it answers, for somebody who hasn't learned it. */
  question: string;
  ability: string;
  buildsOn: string[];
  confusedWith: string;
  sections: string[];
  tasks: string[];
  /** Points of old exams that need it. */
  examPoints: number;
  weight: Weight;
};

export type CourseMap = {
  /** What the Course is about and what is known about its exam. */
  about: string;
  topics: Topic[];
};

/** a, b, …, z, aa, ab, …: the letters before the numbers of a part's keys. */
export function partLetters(index: number): string {
  const last = String.fromCharCode(97 + (index % 26));
  return index < 26 ? last : partLetters(Math.floor(index / 26) - 1) + last;
}

const union = (a: string[], b: string[]) => [...new Set([...a, ...b])];

type Placed = { topic: DraftTopic; weight: Weight; buildsOn: string[] };

/**
 * One map from the topics of all parts and the order the join gave them.
 * What the join merged becomes one topic, what it forgot stays behind its
 * neighbour, and no topic comes before one it builds on.
 */
export function joinedMap(
  drafts: readonly DraftTopic[],
  { course, order }: JoinedOrder,
): CourseMap {
  const byKey = new Map(drafts.map((draft) => [draft.key, draft]));
  /** Where each topic went: its own key, or the one it was merged into. */
  const into = new Map<string, string>();
  const placed: Placed[] = [];
  for (const { keys, weight, buildsOn } of order) {
    const own = keys.filter((key) => byKey.has(key) && !into.has(key));
    const [first] = own;
    if (first === undefined) continue;
    const topic = { ...byKey.get(first)! };
    for (const key of new Set(own)) {
      into.set(key, first);
      const other = byKey.get(key)!;
      topic.sections = union(topic.sections, other.sections);
      topic.tasks = union(topic.tasks, other.tasks);
      // The same tasks can stand under both, so their points don't add up.
      topic.examPoints = Math.max(topic.examPoints, other.examPoints);
      topic.confusedWith ||= other.confusedWith;
    }
    placed.push({ topic, weight, buildsOn });
  }
  let before: string | undefined;
  for (const topic of drafts) {
    if (!into.has(topic.key)) {
      into.set(topic.key, topic.key);
      const at = placed.findIndex((other) => other.topic.key === before);
      placed.splice(at + 1, 0, { topic, weight: "medium", buildsOn: [] });
    }
    before = into.get(topic.key);
  }

  const ordered = inOrder(
    placed.map((item) => ({
      ...item,
      buildsOn: [
        ...new Set(item.buildsOn.flatMap((key) => into.get(key.trim()) ?? [])),
      ].filter((key) => key !== item.topic.key),
    })),
  );
  const ids = new Map(
    ordered.map(({ topic }, index) => [topic.key, `t${index + 1}`]),
  );
  return {
    about: course,
    topics: ordered.map(({ topic, weight, buildsOn }) => ({
      id: ids.get(topic.key)!,
      title: topic.title,
      question: topic.question,
      ability: topic.ability,
      buildsOn: buildsOn.map((key) => ids.get(key)!),
      confusedWith: topic.confusedWith,
      sections: topic.sections,
      tasks: topic.tasks,
      examPoints: topic.examPoints,
      weight,
    })),
  };
}

/** Each after all it builds on, else as given. A circle breaks where it closes. */
function inOrder(list: Placed[]): Placed[] {
  const byKey = new Map(list.map((item) => [item.topic.key, item]));
  const done = new Map<string, Placed>();
  const open = new Set<string>();
  const put = (item: Placed) => {
    const { key } = item.topic;
    if (done.has(key) || open.has(key)) return;
    open.add(key);
    for (const needed of item.buildsOn) put(byKey.get(needed)!);
    const buildsOn = item.buildsOn.filter((needed) => done.has(needed));
    done.set(key, { ...item, buildsOn });
  };
  list.forEach(put);
  return [...done.values()];
}

/** The map with the entries it lacked, each under the topics named for it. */
export function withPlaces(
  map: CourseMap,
  places: ReadonlyArray<{ entry: string; topics: string[] }>,
  entries: readonly Entry[],
): CourseMap {
  const typeOf = new Map(entries.map((entry) => [entry.id, entry.type]));
  return {
    ...map,
    topics: map.topics.map((topic) => {
      const added = (type: Entry["type"]) =>
        places
          .filter(
            ({ entry, topics }) =>
              typeOf.get(entry) === type && topics.includes(topic.id),
          )
          .map(({ entry }) => entry);
      return {
        ...topic,
        sections: union(topic.sections, added("section")),
        tasks: union(topic.tasks, added("task")),
      };
    }),
  };
}

/** Drops ids the model made up, or put on the wrong line. */
export function knownIds(
  topic: DraftTopic,
  { entries }: Pick<Outline, "entries">,
): DraftTopic {
  const typeOf = new Map(entries.map((entry) => [entry.id, entry.type]));
  const all = union(topic.sections, topic.tasks);
  return {
    ...topic,
    sections: all.filter((id) => typeOf.get(id) === "section"),
    tasks: all.filter((id) => typeOf.get(id) === "task"),
  };
}

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();
const list = (ids: string[]) => ids.join(", ") || "-";

/** `toc.md`: the map as the plain text that is stored and that models read. */
export function mapText({ about, topics }: CourseMap): string {
  return [
    `# Course\n${about.replace(/^#/gm, "").trim()}`,
    ...topics.map((topic) =>
      [
        `## ${topic.id} ${oneLine(topic.title)}`,
        `question: ${oneLine(topic.question)}`,
        `ability: ${oneLine(topic.ability)}`,
        `builds on: ${list(topic.buildsOn)}`,
        `confused with: ${oneLine(topic.confusedWith) || "-"}`,
        `sections: ${list(topic.sections)}`,
        `tasks: ${list(topic.tasks)}`,
        `exam points: ${topic.examPoints}`,
        `weight: ${topic.weight}`,
      ].join("\n"),
    ),
  ].join("\n\n");
}

/** Reads `toc.md` back. */
export function parseMapText(text: string): CourseMap {
  const [head = "", ...blocks] = text.split(/^(?=## t\d+ )/m);
  return {
    about: head.replace(/^# Course\n/, "").trim(),
    topics: blocks.map((block) => {
      const [first = "", ...lines] = block.trim().split("\n");
      const [, id = "", title = ""] = first.match(/^## (t\d+) (.*)$/) ?? [];
      const field = (name: string) => {
        const line = lines.find((each) => each.startsWith(`${name}: `));
        const value = line?.slice(name.length + 2) ?? "";
        return value === "-" ? "" : value;
      };
      const ids = (name: string) => field(name).split(", ").filter(Boolean);
      return {
        id,
        title,
        question: field("question"),
        ability: field("ability"),
        buildsOn: ids("builds on"),
        confusedWith: field("confused with"),
        sections: ids("sections"),
        tasks: ids("tasks"),
        examPoints: Number(field("exam points")) || 0,
        weight:
          WEIGHTS.find((weight) => weight === field("weight")) ?? "medium",
      };
    }),
  };
}

/**
 * How much of the old exams' points stands in tasks that need a topic, in
 * whole percent. A task can need several topics, so the shares of all topics
 * add up to more than 100. 0 when no old exam prints points.
 */
export function examShare(
  { examPoints }: Pick<Topic, "examPoints">,
  outline: Outline,
): number {
  const total = oldExams(outline).reduce((sum, exam) => sum + exam.points, 0);
  return total === 0
    ? 0
    : Math.min(100, Math.round((100 * examPoints) / total));
}

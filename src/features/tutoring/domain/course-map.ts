import {
  isTaught,
  questionsOf,
  type Outline,
} from "@/features/tutoring/domain/outline";

/** How much a topic counts in the exam, compared with the others. */
export const WEIGHTS = ["high", "medium", "low"] as const;
type Weight = (typeof WEIGHTS)[number];

/** What still fits into one sitting. Only merging is held to it. */
export const MOST_SECTIONS = 14;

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
};

/** What a topic says of itself. */
type TopicText = Pick<
  DraftTopic,
  "title" | "question" | "ability" | "confusedWith"
>;

/** The answer of the join: one line per topic, in the order to learn them. */
export type JoinedOrder = {
  course: string;
  order: Array<
    /** The texts are empty when the topic stays as it was. */
    { keys: string[]; weight: Weight; buildsOn: string[] } & TopicText
  >;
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
  /** Ids of the questions that test it. Each question has one such topic. */
  tasks: string[];
  /** Ids of questions of other topics that need it too. */
  alsoIn: string[];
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

const union = (...lists: string[][]) => [...new Set(lists.flat())];

type Placed = { topic: DraftTopic; weight: Weight; buildsOn: string[] };

/**
 * The text of several topics as one: what the join wrote for them, and for
 * what it left empty the texts of all, so that nothing they teach is lost.
 */
function mergedText(topics: DraftTopic[], written: TopicText): TopicText {
  const [first] = topics;
  const all = (field: "ability" | "confusedWith") =>
    [...new Set(topics.map((topic) => topic[field].trim()))]
      .filter(Boolean)
      .join(" ");
  if (topics.length === 1) return first!;
  return {
    title: written.title.trim() || first!.title,
    question: written.question.trim() || first!.question,
    ability: written.ability.trim() || all("ability"),
    confusedWith: written.confusedWith.trim() || all("confusedWith"),
  };
}

const plain = (title: string) => title.trim().toLowerCase();

/**
 * The topics of a merge in groups that can really be one topic: each fits into
 * one sitting, and none holds an introduction together with a later look back
 * that needs the topics in between. `late` says that a group is such a look
 * back at the ones before it. All in the order of the Materials.
 */
function groupsOf(
  keys: readonly string[],
  drafts: readonly DraftTopic[],
): Array<{ topics: DraftTopic[]; late: boolean }> {
  const at = new Map(drafts.map(({ title }, index) => [plain(title), index]));
  const groups: Array<{ topics: DraftTopic[]; late: boolean }> = [];
  let from = 0;
  let size = 0;
  for (const [index, topic] of drafts.entries()) {
    if (!keys.includes(topic.key)) continue;
    const group = groups.at(-1);
    const start = from;
    const late =
      group !== undefined &&
      topic.buildsOn.split(";").some((title) => {
        const needed = at.get(plain(title)) ?? -1;
        return needed > start && !keys.includes(drafts[needed]!.key);
      });
    size += topic.sections.length;
    if (group && !late && size <= MOST_SECTIONS) {
      group.topics.push(topic);
      continue;
    }
    groups.push({ topics: [topic], late });
    from = index;
    size = topic.sections.length;
  }
  return groups;
}

const NO_TEXT: TopicText = {
  title: "",
  question: "",
  ability: "",
  confusedWith: "",
};

/**
 * One map from the topics of all parts and the order the join gave them.
 * What the join merged becomes one topic, or several when it can't be one
 * (`groupsOf`): an introduction then goes back to its place in the Materials.
 * What the join forgot stays behind its neighbour, and no topic comes before
 * one it builds on. The tasks come later (`withTasks`).
 */
export function joinedMap(
  drafts: readonly DraftTopic[],
  { course, order }: JoinedOrder,
): CourseMap {
  const byKey = new Map(drafts.map((draft) => [draft.key, draft]));
  /** Where each topic went: its own key, or the one it was merged into. */
  const into = new Map<string, string>();
  const placed: Placed[] = [];
  /** Introductions, by the key of their first topic. */
  const early = new Map<string, Placed>();
  const position = new Map(drafts.map(({ key }, index) => [key, index]));
  for (const { keys, weight, buildsOn, ...written } of order) {
    const own = [...new Set(keys)].filter(
      (key) => byKey.has(key) && !into.has(key),
    );
    const groups = groupsOf(own, drafts);
    const lastLate = groups.findLastIndex(({ late }) => late);
    // The new text speaks of all of them, so it fits none of several.
    const text = groups.length === 1 ? written : NO_TEXT;
    let previous: string[] = [];
    for (const [index, { topics }] of groups.entries()) {
      const [first] = topics;
      for (const { key } of topics) into.set(key, first!.key);
      const isEarly = index < lastLate;
      const item = {
        topic: {
          ...first!,
          ...mergedText(topics, text),
          sections: union(topics.flatMap((topic) => topic.sections)),
        },
        weight,
        buildsOn: [
          // The rest is what the look back needs.
          ...buildsOn.filter(
            (key) =>
              !isEarly ||
              (position.get(key.trim()) ?? 0) < position.get(first!.key)!,
          ),
          ...previous,
        ],
      };
      if (isEarly) early.set(first!.key, item);
      else placed.push(item);
      previous = [first!.key];
    }
  }
  let before: string | undefined;
  for (const topic of drafts) {
    const forgotten = !into.has(topic.key);
    if (forgotten) into.set(topic.key, topic.key);
    const item = forgotten
      ? { topic, weight: "medium" as const, buildsOn: [] }
      : early.get(topic.key);
    if (item) {
      const at = placed.findIndex((other) => other.topic.key === before);
      placed.splice(at + 1, 0, item);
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
      tasks: [],
      alsoIn: [],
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

/** Which topic a question tests, and which others it needs. */
export type TaskPlace = { id: string; main: string; also: string[] };

/**
 * The map with the questions under the topics they test, and printed
 * solutions with their topics. A question counts for one topic only, so the
 * shares of the old exams add up.
 */
export function withTasks(
  map: CourseMap,
  places: readonly TaskPlace[],
): CourseMap {
  const main = new Map<string, string>();
  for (const place of places) {
    const known = map.topics.some(({ id }) => id === place.main);
    if (known && !main.has(place.id)) main.set(place.id, place.main);
  }
  return {
    ...map,
    topics: map.topics.map((topic) => {
      const own = [...main].flatMap(([id, to]) => (to === topic.id ? id : []));
      const also = places
        .filter(({ id, also }) => main.has(id) && also.includes(topic.id))
        .map(({ id }) => id);
      const isSection = (id: string) => id.startsWith("S");
      const tasks = union(
        topic.tasks,
        own.filter((id) => !isSection(id)),
      );
      return {
        ...topic,
        sections: union(topic.sections, own.filter(isSection)),
        tasks,
        alsoIn: union(
          topic.alsoIn,
          also.filter((id) => !isSection(id) && !tasks.includes(id)),
        ),
      };
    }),
  };
}

/** A topic for sections and questions that fit no other. */
export type NewTopic = TopicText & { buildsOn: string[]; entries: string[] };

/**
 * The map with places for what it lacked (`unplaced`), and at its end the new
 * topics. `abilities` are the new texts of topics that got a section, so that
 * they name its ideas too. A new topic without an entry is dropped. It may
 * also take questions of `near` from the topics that have them.
 */
export function withGapsFilled(
  map: CourseMap,
  {
    places,
    abilities,
    topics,
  }: {
    places: ReadonlyArray<{ entry: string; topics: string[] }>;
    abilities: ReadonlyArray<{ topic: string; ability: string }>;
    topics: readonly NewTopic[];
  },
  unplaced: readonly string[],
  near: readonly string[] = [],
): CourseMap {
  const open = new Set(unplaced);
  const movable = new Set(near);
  const moved = new Set<string>();
  const known = new Set(map.topics.map(({ id }) => id));
  const added: Topic[] = [];
  for (const { buildsOn, entries, ...text } of topics) {
    const own = union(entries).filter((id) => open.delete(id));
    if (own.length === 0) continue;
    for (const id of entries) {
      if (!movable.delete(id)) continue;
      moved.add(id);
      own.push(id);
    }
    added.push({
      ...text,
      id: `t${map.topics.length + added.length + 1}`,
      buildsOn: union(buildsOn).filter((id) => known.has(id)),
      sections: own.filter((id) => id.startsWith("S")),
      tasks: own.filter((id) => id.startsWith("T")),
      alsoIn: [],
      weight: "medium",
    });
  }
  const valid = places
    .filter(({ entry }) => open.has(entry))
    .map(({ entry, topics }) => ({
      entry,
      topics: topics.filter((id) => known.has(id)),
    }));
  const placed = withTasks(
    {
      ...map,
      topics: map.topics.map((topic) => ({
        ...topic,
        tasks: topic.tasks.filter((id) => !moved.has(id)),
      })),
    },
    valid
      .filter(({ entry }) => entry.startsWith("T"))
      .map(({ entry, topics: [main = "", ...also] }) => ({
        id: entry,
        main,
        also,
      })),
  );
  return {
    ...placed,
    topics: [
      ...placed.topics.map((topic) => {
        const sections = valid
          .filter(
            ({ entry, topics }) =>
              entry.startsWith("S") && topics.includes(topic.id),
          )
          .map(({ entry }) => entry);
        if (sections.length === 0) return topic;
        const rewritten = abilities.find((each) => each.topic === topic.id);
        return {
          ...topic,
          sections: union(topic.sections, sections),
          ability: rewritten?.ability.trim() || topic.ability,
        };
      }),
      ...added,
    ],
  };
}

/**
 * The map with weights that follow the old exams, where they print points: at
 * least an average share is high, any question at all medium. Without one, a
 * topic counts at most medium, however central the join found it.
 */
export function withExamWeights(map: CourseMap, outline: Outline): CourseMap {
  if (examPoints(outline).total === 0) return map;
  const exam = new Set(examPoints(outline).points.keys());
  const average = 100 / map.topics.length;
  return {
    ...map,
    topics: map.topics.map((topic) => {
      const asked = [...topic.tasks, ...topic.alsoIn].some((id) =>
        exam.has(id),
      );
      return {
        ...topic,
        weight:
          exactShare(topic, outline) >= average
            ? "high"
            : asked || topic.weight === "high"
              ? "medium"
              : topic.weight,
      };
    }),
  };
}

/** Drops ids the model made up. */
export function knownSections(
  topic: DraftTopic,
  { entries }: Pick<Outline, "entries">,
): DraftTopic {
  const sections = new Set(
    entries.filter(({ type }) => type === "section").map(({ id }) => id),
  );
  return {
    ...topic,
    sections: union(topic.sections).filter((id) => sections.has(id)),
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
        `also needed for: ${list(topic.alsoIn)}`,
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
        alsoIn: ids("also needed for"),
        weight:
          WEIGHTS.find((weight) => weight === field("weight")) ?? "medium",
      };
    }),
  };
}

/** The points of every question of the old exams, and their sum. */
function examPoints({ entries }: Pick<Outline, "entries">) {
  const points = new Map(
    entries
      .filter(({ kind }) => kind === "exam")
      .flatMap(questionsOf)
      .map((question) => [question.id, question.points]),
  );
  const total = [...points.values()].reduce((sum, each) => sum + each, 0);
  return { points, total };
}

/** A question that tests the topic counts, one that only needs it doesn't. */
function exactShare(
  { tasks }: Pick<Topic, "tasks">,
  outline: Pick<Outline, "entries">,
): number {
  const { points, total } = examPoints(outline);
  const own = tasks.reduce((sum, id) => sum + (points.get(id) ?? 0), 0);
  return total === 0 ? 0 : (100 * own) / total;
}

/**
 * How much of the old exams' points tests a topic, in whole percent. The
 * shares of all topics add up to about 100. 0 when no old exam prints points.
 */
export const examShare = (
  topic: Pick<Topic, "tasks">,
  outline: Pick<Outline, "entries">,
): number => Math.round(exactShare(topic, outline));

/**
 * Whether the Materials explain a topic. One without is known only from
 * tasks, such as a lecture that is still to come.
 */
export const hasMaterial = (
  { sections }: Pick<Topic, "sections">,
  { entries }: Pick<Outline, "entries">,
): boolean =>
  entries.some((entry) => isTaught(entry) && sections.includes(entry.id));

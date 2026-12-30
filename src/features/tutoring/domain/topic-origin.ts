import type { Outline } from "@/features/tutoring/domain/outline";
import {
  partSchema,
  joinSchema,
  tasksSchema,
  gapsSchema,
  answered,
  pagesSent,
  topicLines,
} from "@/features/tutoring/domain/preparation-calls";
import type { RecordedCall } from "@/lib/ai/recorded-call";

/** Where a finished topic came from, step by step. */
export type TopicOrigin = {
  /** The calls that listed its sections, by section id. */
  listedBy: Record<string, string>;
  /** The drafts it was made from, with the call that made them. */
  drafts: Array<{
    call: string;
    /** Its key in the join, or null when the join isn't in the record. */
    key: string | null;
    title: string;
    sections: string[];
  }>;
  /** What the join did with these drafts. */
  joins: Array<{
    call: string;
    merged: Array<{ key: string | null; title: string }>;
    weight: string;
    /** Whether our code took the merge apart again. */
    undone: boolean;
  }>;
  /** The calls that placed its tasks, solutions and late sections, by id. */
  placedBy: Record<string, string>;
  /** The call that made it for questions no topic answered, if one did. */
  madeBy: string | null;
};

type FinalTopic = {
  id: string;
  title: string;
  question: string;
  sections: string[];
  tasks: string[];
};

export function topicOrigin(
  topic: FinalTopic,
  allTopics: readonly FinalTopic[],
  { entries, documents }: Pick<Outline, "entries" | "documents">,
  calls: readonly RecordedCall[],
): TopicOrigin {
  const lists = calls
    .filter(({ task }) => task === "outline")
    .map((call) => ({ call, ...pagesSent(call) }));
  const nameOf = (id: string) =>
    documents.find((document) => document.id === id)?.name;
  const listedBy = Object.fromEntries(
    topic.sections.flatMap((id) => {
      const entry = entries.find((each) => each.id === id);
      const found =
        entry &&
        lists.findLast(
          ({ document, from, to }) =>
            document === nameOf(entry.document) &&
            entry.pageFrom >= from &&
            entry.pageFrom <= to,
        );
      return found ? [[id, found.call.id]] : [];
    }),
  );

  const { drafts, joins } = draftsOf(topic, allTopics, entries, calls);

  const gaps = answered(calls, "map_gaps", gapsSchema);
  const own = new Set([...topic.tasks, ...topic.sections]);
  const placedBy = Object.fromEntries([
    ...answered(calls, "map_tasks", tasksSchema).flatMap(({ call, answer }) =>
      answer.questions
        .filter(({ id, main }) => own.has(id) && main === topic.id)
        .map(({ id }) => [id, call.id] as const),
    ),
    ...gaps.flatMap(({ call, answer }) =>
      [
        ...answer.places
          .filter(({ topics }) => topics.includes(topic.id))
          .map(({ entry }) => entry),
        ...answer.topics
          .filter(({ title }) => title.trim() === topic.title)
          .flatMap(({ entries }) => entries),
      ]
        .filter((id) => own.has(id))
        .map((id) => [id, call.id] as const),
    ),
  ]);
  const madeBy =
    drafts.length > 0
      ? null
      : (gaps.find(({ answer }) =>
          answer.topics.some(({ title }) => title.trim() === topic.title),
        )?.call.id ?? null);
  return { listedBy, drafts, joins, placedBy, madeBy };
}

/**
 * The drafts a topic was made from: those with its text, or merged into it.
 * Sections alone can't tell, because two drafts may share one or have none.
 */
function draftsOf(
  topic: FinalTopic,
  allTopics: readonly FinalTopic[],
  entries: Outline["entries"],
  calls: readonly RecordedCall[],
): Pick<TopicOrigin, "drafts" | "joins"> {
  const join = answered(calls, "map_join", joinSchema).at(-1);
  const lines = join ? topicLines(join.call) : [];
  const known = new Set(entries.map(({ id }) => id));
  const all = answered(calls, "map_part", partSchema).flatMap(
    ({ call, answer }) =>
      answer.topics.map(({ title, question, sections }) => ({
        call: call.id,
        key:
          lines.find(({ line }) =>
            line.startsWith(`${title.trim()} | ${question.trim()} |`),
          )?.key ?? null,
        title: title.trim(),
        question: question.trim(),
        sections: sections.filter((id) => known.has(id)),
      })),
  );
  type Draft = (typeof all)[number];
  const isIn = (draft: Draft, other: FinalTopic) =>
    draft.sections.length > 0
      ? draft.sections.every((id) => other.sections.includes(id))
      : draft.title === other.title && draft.question === other.question;
  const merges = (join?.answer.order ?? []).map((item) => ({
    ...item,
    drafts: all.filter(({ key }) => key !== null && item.keys.includes(key)),
  }));

  const written = merges.find(
    (merge) =>
      merge.drafts.length > 1 &&
      merge.title.trim() === topic.title &&
      merge.drafts.every(
        (draft) => draft.sections.length === 0 || isIn(draft, topic),
      ),
  );
  const same = all.find(
    ({ title, question }) =>
      title === topic.title && question === topic.question,
  );
  const merge =
    written ?? merges.find((each) => same && each.drafts.includes(same));
  const own =
    written?.drafts ??
    (same
      ? (merge?.drafts ?? [same]).filter(
          (draft) => draft === same || isIn(draft, topic),
        )
      : all.filter((draft) => isIn(draft, topic)));
  return {
    drafts: own.map(({ call, key, title, sections }) => ({
      call,
      key,
      title,
      sections,
    })),
    joins: merge
      ? [
          {
            call: join!.call.id,
            merged: merge.drafts.map(({ key, title }) => ({ key, title })),
            weight: merge.weight,
            undone: merge.drafts.some(
              (draft) =>
                !own.includes(draft) &&
                allTopics.some(
                  (other) => other.id !== topic.id && isIn(draft, other),
                ),
            ),
          },
        ]
      : [],
  };
}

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
  /** The drafts that hold its sections, with the call that made them. */
  drafts: Array<{
    call: string;
    key: string;
    title: string;
    sections: string[];
  }>;
  /** What the join did with these drafts. */
  joins: Array<{
    call: string;
    merged: Array<{ key: string; title: string }>;
    weight: string;
    /** Whether our code took the merge apart again. */
    undone: boolean;
  }>;
  /** The calls that gave it its tasks, by question or solution id. */
  placedBy: Record<string, string>;
  /** The call that made it for questions no topic answered, if one did. */
  madeBy: string | null;
};

type FinalTopic = {
  id: string;
  title: string;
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

  const join = answered(calls, "map_join", joinSchema).at(-1);
  const lines = join ? topicLines(join.call) : [];
  const allDrafts = answered(calls, "map_part", partSchema).flatMap(
    ({ call, answer }) =>
      answer.topics.map(({ title, question, sections }) => ({
        call: call.id,
        key:
          lines.find(
            (line) =>
              line.title === title.trim() && line.text === question.trim(),
          )?.key ?? "?",
        title,
        sections,
      })),
  );
  const holds = (own: { sections: string[] }, other: { sections: string[] }) =>
    own.sections.some((id) => other.sections.includes(id));
  const drafts = allDrafts.filter((draft) => holds(draft, topic));
  const joins = (join?.answer.order ?? [])
    .filter(({ keys }) => drafts.some(({ key }) => keys.includes(key)))
    .map(({ keys, weight }) => {
      const merged = allDrafts.filter(({ key }) => keys.includes(key));
      return {
        call: join!.call.id,
        merged: merged.map(({ key, title }) => ({ key, title })),
        weight,
        undone:
          allTopics.filter((each) => merged.some((draft) => holds(draft, each)))
            .length > 1,
      };
    });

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

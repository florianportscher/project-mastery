import type { CourseMap, Topic } from "@/features/tutoring/domain/course-map";
import {
  placeIds,
  type Entry,
  type Outline,
} from "@/features/tutoring/domain/outline";

/** A Material page by page: what was listed there, and where it went. */
export type MaterialTopics = {
  id: string;
  materialId: string;
  name: string;
  entries: Array<{
    entry: Entry;
    /** The topics it is in, each once. None when no topic uses it. */
    topics: Topic[];
  }>;
  /** Every topic with something of this Material, in the order to learn them. */
  topics: Topic[];
};

/** Each Material with its entries by page, however they are numbered. */
export function topicsByMaterial(
  { documents, entries }: Outline,
  { topics }: CourseMap,
): MaterialTopics[] {
  return documents.map((document) => {
    const own = entries
      .filter((entry) => entry.document === document.id)
      .toSorted((a, b) => a.pageFrom - b.pageFrom || a.pageTo - b.pageTo)
      .map((entry) => {
        const ids = new Set([entry.id, ...placeIds(entry)]);
        return {
          entry,
          topics: topics.filter(({ sections, tasks }) =>
            [...sections, ...tasks].some((id) => ids.has(id)),
          ),
        };
      });
    return {
      ...document,
      entries: own,
      topics: topics.filter((topic) =>
        own.some((each) => each.topics.includes(topic)),
      ),
    };
  });
}

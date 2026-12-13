import "server-only";
import { z } from "zod";
import { loadCourseChunkSpans } from "@/features/ingestion/server";
import {
  topicAnchors,
  topicReadingSections,
  type ReadingSection,
} from "@/features/knowledge-map/domain/topic-reading";
import { loadStoredMap } from "@/features/knowledge-map/server/stored-map";
import { loadTopicTree } from "@/features/knowledge-map/server/stored-topics";
import { getUser } from "@/lib/auth/user";
import { createClient } from "@/lib/supabase/server";
import type { Supabase } from "@/lib/supabase/types";

type TopicKc = { id: string; name: string };

export type CourseTopic = {
  id: string;
  /** The Topic it sits in; null at the top. */
  parentId: string | null;
  name: string;
  /** Null for a Topic without KCs of its own. */
  centralQuestion: string | null;
  /** Its own KCs, in teaching order. */
  kcs: TopicKc[];
  /** Prerequisites from outside the Topic, in map order. */
  anchors: TopicKc[];
  /** The Topic's Reading sections, cut on this read, in order. */
  readingSections: ReadingSection[];
};

/**
 * The Course's whole Topic tree in tree order (a parent before its
 * children), each Topic with its own KCs in teaching order,
 * its anchors and its Reading sections, both derived on read (ADR 0020).
 * Empty before a build stored Topics. Reads for the signed-in Student,
 * where Row Level Security leaves another Student's Course empty, or on
 * `client` when given, such as the admin client of a workflow.
 */
export async function loadCourseTopics(
  courseId: string,
  client?: Supabase,
): Promise<CourseTopic[]> {
  if (!client) {
    if (!z.uuid().safeParse(courseId).success || !(await getUser())) return [];
  }
  const supabase = client ?? (await createClient());
  const topics = await loadTopicTree(supabase, courseId);
  if (topics.length === 0) return [];
  const [map, chunks] = await Promise.all([
    loadStoredMap(supabase, courseId),
    loadCourseChunkSpans(supabase, courseId),
  ]);
  const kcs = new Map(map.kcs.map((kc) => [kc.id, kc]));
  const listed = (id: string): TopicKc => ({
    id,
    name: kcs.get(id)?.name ?? id,
  });
  return topics.map((topic) => ({
    id: topic.id,
    parentId: topic.parentId,
    name: topic.name,
    centralQuestion: topic.centralQuestion,
    kcs: topic.kcs.map(listed),
    anchors: topicAnchors(topic.kcs, map),
    readingSections: topicReadingSections(
      topic.id,
      topic.kcs.flatMap((id) => kcs.get(id)?.sources ?? []),
      chunks,
    ),
  }));
}

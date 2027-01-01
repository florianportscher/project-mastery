import "server-only";
import {
  chapterGuideFile,
  readGuide,
} from "@/features/tutoring/domain/chapter-guide";
import { readFiles } from "@/features/tutoring/server/course-files";
import { failed } from "@/lib/supabase/failed";
import type { AdminSupabase, Supabase } from "@/lib/supabase/types";

/** The topics of a Course that the Student finished by explaining them. */
export async function explainedOverviews(
  client: Supabase,
  courseId: string,
): Promise<string[]> {
  const { data, error } = await client
    .from("tasks")
    .select("topic")
    .eq("course_id", courseId)
    .eq("kind", "explain")
    .eq("verdict", "correct");
  if (error) failed("Loading the explanations", error);
  const topics = [...new Set(data.map(({ topic }) => topic))];
  if (topics.length === 0) return [];
  const files = await readFiles(client, courseId, topics.map(chapterGuideFile));
  return topics.filter(
    (topic) => readGuide(files[chapterGuideFile(topic)])?.isOverview,
  );
}

type TopicOf = { owner: string; courseId: string; topic: string };

/** Whether the topic only introduces a field, so that explaining it is enough. */
export async function isOverview(
  client: AdminSupabase | Supabase,
  { courseId, topic }: Omit<TopicOf, "owner">,
): Promise<boolean> {
  const name = chapterGuideFile(topic);
  const { [name]: guide } = await readFiles(client, courseId, [name]);
  return readGuide(guide)?.isOverview ?? false;
}

/**
 * Whether the Student has finished the topic by explaining it. What they do
 * in it afterwards doesn't take that back.
 */
export async function hasExplainedOverview(
  client: AdminSupabase | Supabase,
  topic: TopicOf,
): Promise<boolean> {
  if (!(await isOverview(client, topic))) return false;
  const { data, error } = await client
    .from("tasks")
    .select("id")
    .eq("course_id", topic.courseId)
    .eq("owner", topic.owner)
    .eq("topic", topic.topic)
    .eq("kind", "explain")
    .eq("verdict", "correct")
    .limit(1);
  if (error) failed("Loading the explanation", error);
  return data.length > 0;
}

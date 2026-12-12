import "server-only";
import { getBriefNotes } from "@/features/brief/server";
import { loadCourseLanguage } from "@/features/ingestion/server";
import {
  buildTopicGraph,
  loadKcAssumes,
  loadReadingSections,
  loadTopicTree,
  topicAnchors,
} from "@/features/knowledge-map/server";
import {
  openWrongIdeasOf,
  type OpenWrongIdea,
} from "@/features/study/domain/close";
import { topicFacts } from "@/features/study/domain/topic-facts";
import { tutorContext } from "@/features/study/domain/tutor-context";
import { loadAskedProblems } from "@/features/study/server/attempts";
import { loadMemory } from "@/features/study/server/memory";
import { taskGrade } from "@/features/study/domain/mock-grading";
import { loadMaterialNotes } from "@/features/study/server/notes";
import { loadReadyProblems } from "@/features/study/server/problems";
import { loadSessionQuestions } from "@/features/study/server/questions";
import {
  loadReservedChunks,
  withoutReserved,
  withoutReservedSections,
} from "@/features/study/server/reserved-exam";
import { readingLabel } from "@/features/study/server/source-view";
import type { TutorSession } from "@/features/study/server/sessions";
import { loadStudy } from "@/features/study/server/study-state";
import { getTimeZone } from "@/lib/time-zone-server";
import type { ContextMockTask, TutorContext } from "@/features/study/types";
import { failed } from "@/lib/supabase/failed";
import type { Supabase } from "@/lib/supabase/types";

/**
 * Reads what a Chat's reply tutors with at `now` and derives its tutor
 * context (`tutorContext`). Returns the reads the tools share too: the map
 * and Reading sections without the reserved exam, the reserved chunks, the
 * Topics and the exam facts. `openedSections` are the Reading sections the
 * session's `showReading` calls opened.
 */
export async function loadTutorContext(
  supabase: Supabase,
  {
    courseId,
    session,
    openedSections,
  }: {
    courseId: string;
    session: TutorSession | null;
    openedSections: string[];
  },
  now: Date,
) {
  const timeZone = await getTimeZone();
  const [
    study,
    storedReadings,
    reserved,
    memory,
    briefNotes,
    materialNotes,
    assumes,
    asked,
    ready,
    questions,
    mock,
    topicTree,
    language,
  ] = await Promise.all([
    loadStudy(supabase, courseId, now, timeZone),
    loadReadingSections(supabase, courseId),
    loadReservedChunks(supabase, courseId),
    loadMemory(supabase, courseId),
    getBriefNotes(supabase, courseId),
    loadMaterialNotes(supabase, courseId),
    loadKcAssumes(supabase, courseId),
    loadAskedProblems(supabase, courseId),
    loadReadyProblems(supabase, courseId),
    session ? loadSessionQuestions(supabase, session.id) : [],
    session?.mockId ? loadMockTasks(supabase, session.mockId) : null,
    loadTopicTree(supabase, courseId),
    loadCourseLanguage(supabase, courseId),
  ]);
  // The reserved exam stays unseen: the tutor never gets its chunks.
  const map = withoutReserved(study.map, reserved);
  const readings = withoutReservedSections(storedReadings, reserved);
  const { notes: topicNotes, openWrongIdeas } = await loadTopicNotes(
    supabase,
    study.topics.map(({ id }) => id),
  );
  const sectionViews = new Map(
    [...readings].map(([topicId, sections]) => [
      topicId,
      sections.map((section) => ({
        id: section.id,
        label: readingLabel(section),
      })),
    ]),
  );
  const allSections = [...sectionViews.values()].flat();
  const kcNames = new Map(map.kcs.map((kc) => [kc.id, kc.name]));
  const facts = topicFacts({
    topics: study.topics,
    kcNames,
    arrows: buildTopicGraph(
      topicTree.map((topic) => ({
        ...topic,
        kcs: topic.kcs.map((id) => ({ id, name: kcNames.get(id) ?? id })),
      })),
      map,
    ).edges,
    prerequisites: map.prerequisites,
    exercises: map.exercises,
  });

  const context: TutorContext = tutorContext({
    timeZone,
    now,
    exam: study.exam,
    language,
    kcs: map.kcs.map((kc) => ({
      id: kc.id,
      name: kc.name,
      assumes: assumes.get(kc.id) ?? [],
    })),
    anchors: (kcIds) => topicAnchors(kcIds, map).map(({ id }) => id),
    topics: study.topics,
    scope: study.scope,
    ranked: study.ranked,
    recall: study.recall,
    attempts: study.attempts,
    session: {
      id: session?.id ?? "",
      startedAt: session?.startedAt ?? now.toISOString(),
      plannedMinutes: session?.plannedMinutes ?? null,
      questions,
      readings: [...new Set(openedSections)].flatMap(
        (id) => allSections.find((section) => section.id === id) ?? [],
      ),
    },
    readings: sectionViews,
    unseenProblems: [
      ...map.exercises.filter(({ id }) => !asked.has(id)),
      ...ready.filter(({ id }) => !asked.has(id)),
    ],
    topicFacts: facts,
    openWrongIdeas: openWrongIdeas.filter(({ kcId }) => kcNames.has(kcId)),
    notes: { topics: topicNotes, memory, briefNotes, materialNotes },
    mock,
  });
  return {
    context,
    map,
    readings,
    reserved,
    topics: study.topics,
    exam: study.exam,
    topicFacts: facts,
  };
}

async function loadTopicNotes(
  supabase: Supabase,
  topicIds: string[],
): Promise<{ notes: Map<string, string>; openWrongIdeas: OpenWrongIdea[] }> {
  if (topicIds.length === 0) return { notes: new Map(), openWrongIdeas: [] };
  const { data, error } = await supabase
    .from("topic_notes")
    .select("topic_id, text, open_wrong_ideas")
    .in("topic_id", topicIds);
  if (error) failed("Loading the Topic notes", error);
  return {
    notes: new Map(data.map((row) => [row.topic_id, row.text])),
    openWrongIdeas: data.flatMap((row) =>
      openWrongIdeasOf(row.open_wrong_ideas),
    ),
  };
}

async function loadMockTasks(
  supabase: Supabase,
  mockId: string,
): Promise<ContextMockTask[]> {
  const { data, error } = await supabase
    .from("mock_items")
    .select(
      "prompt, points, points_awarded, steps, graded_at, check, exercise_id, problem_id, questions(answer_text)",
    )
    .eq("mock_id", mockId)
    .order("position");
  if (error) failed("Loading the mock's tasks", error);
  const lost = (task: ContextMockTask) => task.points - (task.awarded ?? 0);
  return data
    .map((item): ContextMockTask => {
      const grade = taskGrade(item);
      return {
        prompt: item.prompt,
        answer: item.questions?.answer_text ?? null,
        points: item.points,
        awarded: item.points_awarded,
        reasons:
          grade?.status === "graded"
            ? grade.steps.map(
                ({ points, reason }) => `${reason} (${points} points)`,
              )
            : [],
        problemId: item.exercise_id ?? item.problem_id,
      };
    })
    .toSorted((a, b) => lost(b) - lost(a));
}

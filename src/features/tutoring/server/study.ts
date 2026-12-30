import "server-only";
import { getMaterialList } from "@/features/courses/server";
import {
  examShare,
  knowsShares,
  oldExams,
  sectionsOf,
  uncovered,
  type CourseMap,
  type Topic,
} from "@/features/tutoring/domain/course-map";
import { modeOf, nextTopic } from "@/features/tutoring/domain/plan";
import {
  isBefore,
  preparationCutoff,
  preparationOutdated,
  preparationStopped,
  replyCutoff,
  replyStopped,
  startCutoff,
} from "@/features/tutoring/domain/session";
import { chatSchema } from "@/features/tutoring/schemas";
import { readCourseFiles } from "@/features/tutoring/server/course-files";
import { getPreparation } from "@/features/tutoring/server/preparation-store";
import { getTopicSteps } from "@/features/tutoring/server/topic";
import type {
  PreparationState,
  StudyState,
  TopicItem,
  TopicSection,
} from "@/features/tutoring/types";
import { failed } from "@/lib/supabase/failed";
import { createClient } from "@/lib/supabase/server";

/**
 * Where the signed-in Student is in a Course: its preparation, topics and
 * plan. Row Level Security scopes every read.
 */
export async function getStudyState(courseId: string): Promise<StudyState> {
  const supabase = await createClient();
  const [{ map, plan }, materials, preparation, session, steps] =
    await Promise.all([
      readCourseFiles(supabase, courseId),
      getMaterialList(courseId),
      getPreparation(supabase, courseId),
      supabase
        .from("sessions")
        .select("working, heartbeat_at, chat")
        .eq("course_id", courseId)
        .eq("kind", "briefing")
        .maybeSingle(),
      getTopicSteps(supabase, courseId),
    ]);
  if (session.error) failed("Loading the briefing", session.error);

  const state = toPreparationState(preparation);
  if (state.status !== "ready" || !map) {
    return {
      preparation:
        state.status === "ready"
          ? { status: "failed", failure: preparationOutdated }
          : state,
      notIncluded: [],
      hasOldExam: false,
      sections: [],
      uncovered: { count: 0, examShare: 0 },
      nextTopicId: null,
      plan: null,
      briefing: null,
    };
  }

  const included = new Set(map.documents.map((each) => each.materialId));
  const exams = oldExams(map);
  return {
    preparation: state,
    notIncluded: materials
      .filter(({ id }) => !included.has(id))
      .map(({ name }) => name),
    hasOldExam: exams.length > 0,
    sections: toSections(map, (topic) => ({
      id: topic.id,
      title: topic.title,
      question: topic.question,
      examShare: knowsShares(map)
        ? examShare(map, (question) => question.topic === topic.id)
        : null,
      mode: plan && modeOf(plan, topic),
      step: steps.get(topic.id) ?? null,
    })),
    uncovered: {
      count: exams.flatMap(({ questions }) => questions).filter(uncovered)
        .length,
      examShare: examShare(map, uncovered),
    },
    nextTopicId: plan?.confirmed
      ? (nextTopic(map.topics, plan, steps)?.id ?? null)
      : null,
    plan: plan && {
      examDate: plan.examDate,
      hoursPerWeek: plan.hoursPerWeek,
      goal: plan.goal,
      confirmed: plan.confirmed,
      kept: map.parts
        .filter(({ id }) => plan.keptParts.includes(id))
        .map(({ title }) => title),
    },
    briefing: session.data && toBriefing(session.data),
  };
}

/** The Course's preparation alone, for pages that don't show its topics. */
export async function getPreparationState(
  courseId: string,
): Promise<PreparationState> {
  return toPreparationState(
    await getPreparation(await createClient(), courseId),
  );
}

const toSections = (
  map: CourseMap,
  toItem: (topic: Topic) => TopicItem,
): TopicSection[] =>
  sectionsOf(map).map((section) =>
    "announced" in section
      ? {
          id: section.announced.id,
          title: section.announced.title,
          file: null,
          examShare: examShare(
            map,
            ({ announced }) => announced === section.announced.id,
          ),
          topics: [],
        }
      : {
          id: section.part.id,
          title: section.part.title,
          file:
            map.documents.find(({ id }) => id === section.part.place.document)
              ?.name ?? null,
          examShare: 0,
          topics: map.topics
            .filter(({ part }) => part === section.part.id)
            .map(toItem),
        },
  );

function toPreparationState({
  preparation: row,
  start,
}: Awaited<ReturnType<typeof getPreparation>>): PreparationState {
  if (typeof start === "object" && !isBefore(start.at, startCutoff())) {
    return { status: "none", startsAt: start.at };
  }
  if (!row || row.status === "cleared") {
    return {
      status: "none",
      startsAt: null,
      ...(start === "reading" && { isWaiting: true }),
    };
  }
  if (row.status === "ready") return { status: "ready" };
  if (row.status === "failed") {
    return { status: "failed", failure: row.failure ?? preparationStopped };
  }
  return isBefore(row.heartbeat_at, preparationCutoff())
    ? { status: "failed", failure: preparationStopped }
    : { status: "running", progress: row.progress };
}

function toBriefing(row: {
  working: boolean;
  heartbeat_at: string;
  chat: unknown;
}) {
  const chat = chatSchema.parse(row.chat);
  const died = row.working && isBefore(row.heartbeat_at, replyCutoff());
  return died
    ? { working: false, chat: [...chat, replyStopped] }
    : { working: row.working, chat };
}

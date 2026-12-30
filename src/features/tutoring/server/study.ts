import "server-only";
import { getMaterialList } from "@/features/courses/server";
import { examShare, hasMaterial } from "@/features/tutoring/domain/course-map";
import { oldExams } from "@/features/tutoring/domain/outline";
import { modeOf, nextTopic } from "@/features/tutoring/domain/plan";
import {
  isBefore,
  preparationCutoff,
  preparationOutdated,
  preparationStopped,
  replyCutoff,
  replyStopped,
} from "@/features/tutoring/domain/session";
import { chatSchema } from "@/features/tutoring/schemas";
import { readCourseFiles } from "@/features/tutoring/server/course-files";
import { getTopicSteps } from "@/features/tutoring/server/topic";
import type { PreparationState, StudyState } from "@/features/tutoring/types";
import { failed } from "@/lib/supabase/failed";
import { createClient } from "@/lib/supabase/server";

/**
 * Where the signed-in Student is in a Course: its preparation, topics and
 * plan. Row Level Security scopes every read.
 */
export async function getStudyState(courseId: string): Promise<StudyState> {
  const supabase = await createClient();
  const [files, materials, preparation, session, steps] = await Promise.all([
    readCourseFiles(supabase, courseId),
    getMaterialList(courseId),
    supabase
      .from("preparations")
      .select("status, progress, failure, heartbeat_at")
      .eq("course_id", courseId)
      .maybeSingle(),
    supabase
      .from("sessions")
      .select("working, heartbeat_at, chat")
      .eq("course_id", courseId)
      .eq("kind", "briefing")
      .maybeSingle(),
    getTopicSteps(supabase, courseId),
  ]);
  if (preparation.error) failed("Loading the preparation", preparation.error);
  if (session.error) failed("Loading the briefing", session.error);

  const state = toPreparationState(preparation.data);
  const { outline, map, plan } = files;
  const prepared = state.status === "ready" && outline && map;
  if (!prepared) {
    return {
      preparation:
        state.status === "ready"
          ? { status: "failed", failure: preparationOutdated }
          : state,
      notIncluded: [],
      hasOldExam: false,
      topics: [],
      nextTopicId: null,
      plan: null,
      briefing: null,
    };
  }

  const nameOf = new Map(materials.map(({ id, name }) => [id, name]));
  const included = new Set(outline.documents.map((each) => each.materialId));
  return {
    preparation: state,
    notIncluded: materials
      .filter(({ id }) => !included.has(id))
      .map(({ name }) => name),
    hasOldExam: oldExams(outline).length > 0,
    topics: map.topics.map((topic) => ({
      id: topic.id,
      title: topic.title,
      question: topic.question,
      weight: topic.weight,
      examShare: examShare(topic, outline),
      hasMaterial: hasMaterial(topic, outline),
      mode: plan && modeOf(plan, topic),
      step: steps.get(topic.id) ?? null,
    })),
    nextTopicId: plan?.confirmed
      ? (nextTopic(map.topics, plan, outline, steps)?.id ?? null)
      : null,
    plan: plan && {
      examDate: plan.examDate,
      hoursPerWeek: plan.hoursPerWeek,
      goal: plan.goal,
      confirmed: plan.confirmed,
      // One that was deleted meanwhile has nothing left to keep.
      kept: plan.lockedMaterialIds.flatMap((id) => nameOf.get(id) ?? []),
    },
    briefing: session.data && toBriefing(session.data),
  };
}

function toPreparationState(
  row: {
    status: string;
    progress: string | null;
    failure: string | null;
    heartbeat_at: string;
  } | null,
): PreparationState {
  if (!row || row.status === "cleared") return { status: "none" };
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

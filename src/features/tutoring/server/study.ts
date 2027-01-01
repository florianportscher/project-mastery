import "server-only";
import { getMaterialList } from "@/features/courses/server";
import { isParseRunning } from "@/features/ingestion/server";
import {
  foundationOf,
  newPlaces,
  oldExams,
  sectionsOf,
  uncovered,
  type CourseMap,
  type Question,
  type Topic,
} from "@/features/tutoring/domain/course-map";
import {
  groupText,
  groupViews,
} from "@/features/tutoring/domain/exercise-groups";
import { modeOf, nextTopic } from "@/features/tutoring/domain/plan";
import {
  askedIn,
  type Asked,
  exerciseSheets,
  relevantMap,
  withTwins,
} from "@/features/tutoring/domain/relevance";
import {
  isBefore,
  preparationCutoff,
  preparationOutdated,
  preparationStopped,
  startCutoff,
} from "@/features/tutoring/domain/session";
import { toConversation } from "@/features/tutoring/server/conversation";
import { readCourseFiles } from "@/features/tutoring/server/course-files";
import { getPreparation } from "@/features/tutoring/server/preparation-store";
import { getTopicsBegun } from "@/features/tutoring/server/topic";
import type {
  PreparationState,
  StudyState,
  TopicItem,
  TopicSection,
} from "@/features/tutoring/types";
import { failed } from "@/lib/supabase/failed";
import { createClient } from "@/lib/supabase/server";

const FAILURE_SHOWN_MS = 10 * 60 * 1000;

/**
 * Where the signed-in Student is in a Course: its preparation, topics and
 * plan. Row Level Security scopes every read.
 */
export async function getStudyState(courseId: string): Promise<StudyState> {
  const supabase = await createClient();
  const [{ map, plan }, materials, preparation, session, { steps, seen }] =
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
      getTopicsBegun(supabase, courseId),
    ]);
  if (session.error) failed("Loading the briefing", session.error);

  const state = toPreparationState(preparation);
  if (!map) {
    return {
      preparation:
        state.status === "ready"
          ? {
              status: "failed",
              failure: preparationOutdated,
              hasTopics: false,
            }
          : { ...state, hasTopics: false },
      changes: { added: [], deleted: [], unreadable: [] },
      hasOldExam: false,
      hasSheet: false,
      sections: [],
      uncovered: 0,
      nextTopicId: null,
      plan: null,
      briefing: null,
    };
  }

  const included = new Set(map.documents.map((each) => each.materialId));
  const missing = materials.filter(({ id }) => !included.has(id));
  const canBeUsed = (parse: (typeof materials)[number]["parse"]) =>
    parse.status === "parsed" || isParseRunning(parse);
  const nameOf = ({ name, versionsBefore }: (typeof materials)[number]) =>
    versionsBefore.length > 0 ? `${name} (new version)` : name;
  // An old version is not listed, but still used.
  const here = new Set(
    materials.flatMap(({ id, versionsBefore }) => [id, ...versionsBefore]),
  );
  const relevant = relevantMap(map, plan);
  // Before they say what is relevant, a number would claim too much.
  const asked = (is: (question: Question) => boolean) =>
    plan?.confirmed ? askedIn(relevant, is) : null;
  const foundation = ({ id }: Topic) => {
    const found = foundationOf(map.topics, id);
    const above = found && asked(found.asksAbove);
    return above && { topics: found.direct.length, asked: above };
  };
  return {
    preparation: state,
    changes: {
      added: missing.filter(({ parse }) => canBeUsed(parse)).map(nameOf),
      unreadable: missing.filter(({ parse }) => !canBeUsed(parse)).map(nameOf),
      deleted: map.documents
        .filter(({ materialId }) => !here.has(materialId))
        .map(({ name }) => name),
    },
    hasOldExam: oldExams(map).length > 0,
    hasSheet: exerciseSheets(map).length > 0,
    sections: toSections(map, asked, (topic) => ({
      id: topic.id,
      title: topic.title,
      question: topic.question,
      asked: asked((question) => question.topic === topic.id),
      foundation: foundation(topic),
      mode: plan && modeOf(plan, topic),
      step: steps.get(topic.id) ?? null,
      hasNewMaterial: newPlaces(topic, seen.get(topic.id)).length > 0,
    })),
    uncovered: plan?.confirmed
      ? oldExams(relevant)
          .flatMap(({ questions }) => questions)
          .filter(uncovered).length
      : 0,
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
        .map(({ title, gone }) => (gone ? `${title} (file deleted)` : title)),
      notRelevant: withTwins(map, plan.notRelevant)
        // The same exam once more is no second one to name.
        .filter(
          ({ repeats }) =>
            repeats === null || !plan.notRelevant.includes(repeats),
        )
        .map(({ title }) => title),
      exercises: groupViews(relevant, plan.groupWeights).map((group) => ({
        name: group.name,
        count: group.exercises.length,
        counts: groupText(group),
      })),
    },
    briefing: session.data && toConversation(session.data),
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
  asked: (is: (question: Question) => boolean) => Asked | null,
  toItem: (topic: Topic) => TopicItem,
): TopicSection[] =>
  sectionsOf(map).map((section) =>
    "announced" in section
      ? {
          id: section.announced.id,
          title: section.announced.title,
          file: "announced" as const,
          asked: asked(({ announced }) => announced === section.announced.id),
          topics: [],
        }
      : {
          id: section.part.id,
          title: section.part.title,
          file:
            map.documents.find(
              ({ id }) => id === section.part.place.document,
            ) ?? ("deleted" as const),
          asked: null,
          topics: map.topics
            .filter(({ part }) => part === section.part.id)
            .map(toItem),
        },
  );

function toPreparationState({
  preparation: row,
  start,
  isPrepared: hasTopics,
}: Awaited<ReturnType<typeof getPreparation>>): PreparationState {
  if (typeof start === "object" && !isBefore(start.at, startCutoff())) {
    return { status: "none", startsAt: start.at, hasTopics };
  }
  // New files that are read while there are topics are taken in after that.
  const isHeld = !row || row.status === "cleared";
  if (isHeld || (row.status === "ready" && start === "reading")) {
    return {
      status: "none",
      startsAt: null,
      hasTopics,
      ...(start === "reading" && { isWaiting: true }),
    };
  }
  if (row.status === "ready") {
    return {
      status: "ready",
      hasTopics,
      // Why a change came to nothing. Later nobody waits for it any more.
      ...(row.failure &&
        Date.now() - Date.parse(row.heartbeat_at) < FAILURE_SHOWN_MS && {
          failure: row.failure,
        }),
    };
  }
  const isStopped =
    row.status === "running" && isBefore(row.heartbeat_at, preparationCutoff());
  return row.status === "running" && !isStopped
    ? { status: "running", progress: row.progress, hasTopics }
    : {
        status: "failed",
        failure: (!isStopped && row.failure) || preparationStopped,
        hasTopics,
      };
}

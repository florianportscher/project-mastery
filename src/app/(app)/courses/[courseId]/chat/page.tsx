import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Chat, newChatPath } from "@/features/chat";
import { newChat } from "@/features/chat/server";
import { isDeveloper } from "@/features/dev-inspector/server";
import { getCourse, getMaterialList } from "@/features/courses/server";
import { courseMapPath, topicPath } from "@/features/knowledge-map";
import { getTopicNames } from "@/features/knowledge-map/server";
import {
  isTodayMessage,
  MOCK_REVIEW_MESSAGE,
  sessionLength,
  TodayCard,
  topicMessageFor,
} from "@/features/study";
import { getStudyState } from "@/features/study/server";
import { getDailyLimitStatus } from "@/features/usage/server";
import { requireUser } from "@/lib/auth/user";

export const metadata: Metadata = {
  title: "New chat",
};

/**
 * A new Chat in a Course, whose empty state shows the Today card. It is
 * stored with its first message. With `?say=` naming one of the Today
 * card's first messages, it sends that message as the Student at once.
 * With `?mock=` naming a graded Mock exam, its session goes through that
 * mock, and it starts at once. With `?topic=` naming a Topic of this Course,
 * it sends "Let's study <name>." at once. With a Today message or a Topic,
 * `?minutes=` gives the session its length.
 */
export default async function NewChatPage({
  params,
  searchParams,
}: PageProps<"/courses/[courseId]/chat">) {
  const { courseId } = await params;
  const { say, mock, minutes, topic } = await searchParams;
  // The server checks it is the Student's graded mock of this Course.
  const mockId = typeof mock === "string" ? mock : undefined;
  // Signing in returns with the query, so the message is still sent.
  const query = new URLSearchParams(
    Object.entries({ say, mock, minutes, topic }).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string",
    ),
  );
  const user = await requireUser(
    query.size > 0
      ? `${newChatPath(courseId)}?${query}`
      : newChatPath(courseId),
  );
  const [course, dailyLimit, materials, study, topicNames, developer] =
    await Promise.all([
      getCourse(courseId),
      getDailyLimitStatus(),
      getMaterialList(courseId),
      getStudyState(courseId),
      typeof topic === "string" ? getTopicNames(courseId) : [],
      isDeveloper(),
    ]);
  if (!course) notFound();
  const chat = newChat(course.id);
  const topicMessage = topicMessageFor(topicNames, topic);

  return (
    <Chat
      key={chat.id}
      chat={chat}
      isNew
      materials={materials}
      ownerId={user.id}
      initialMessage={
        mockId ? MOCK_REVIEW_MESSAGE : isTodayMessage(say) ? say : topicMessage
      }
      mockId={mockId}
      minutes={
        isTodayMessage(say) || topicMessage ? sessionLength(minutes) : undefined
      }
      emptyState={
        <TodayCard
          state={study}
          mapHref={courseMapPath(courseId)}
          topicHref={(topicId) => topicPath(courseId, topicId)}
          chatHref={newChatPath(courseId)}
        />
      }
      dailyLimit={dailyLimit}
      showDetails={developer}
    />
  );
}

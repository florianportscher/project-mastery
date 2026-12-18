import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ChapterView, chapterPath } from "@/features/chapters";
import { getChapter } from "@/features/chapters/server";
import { WithSourcePane } from "@/features/courses";
import { SendToDeveloper } from "@/features/dev-inspector";
import { isDeveloper } from "@/features/dev-inspector/server";
import { goOnToTasks, sessionOf } from "@/features/session/server";
import { requireUser } from "@/lib/auth/user";

export const metadata: Metadata = {
  title: "Chapter",
};

export default async function ChapterPage({
  params,
}: PageProps<"/courses/[courseId]/chapters/[chapterId]">) {
  const { courseId, chapterId } = await params;
  await requireUser(chapterPath(courseId, chapterId));
  const chapter = await getChapter(courseId, chapterId);
  if (!chapter) notFound();
  const sessionId = (await isDeveloper())
    ? await sessionOf(courseId, { chapterId })
    : null;
  return (
    <WithSourcePane courseId={courseId}>
      <ChapterView
        courseId={courseId}
        chapter={chapter}
        goOn={goOnToTasks}
        developer={
          sessionId && (
            <SendToDeveloper
              courseId={courseId}
              sessionId={sessionId}
              sent={false}
            />
          )
        }
      />
    </WithSourcePane>
  );
}

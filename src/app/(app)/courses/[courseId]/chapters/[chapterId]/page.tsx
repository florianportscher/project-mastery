import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ChapterView, chapterPath } from "@/features/chapters";
import { getChapter } from "@/features/chapters/server";
import { WithSourcePane } from "@/features/courses";
import { SendToDeveloper } from "@/features/dev-inspector";
import { isDeveloper } from "@/features/dev-inspector/server";
import { sessionPath } from "@/features/session";
import { sessionOf } from "@/features/session/server";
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
      <div className="min-w-0 flex-1 overflow-y-auto">
        <ChapterView
          courseId={courseId}
          chapter={chapter}
          nextHref={sessionPath(courseId, { readChapter: true })}
        />
        {sessionId && (
          <div className="px-4 pb-6">
            <SendToDeveloper
              courseId={courseId}
              sessionId={sessionId}
              sent={false}
            />
          </div>
        )}
      </div>
    </WithSourcePane>
  );
}

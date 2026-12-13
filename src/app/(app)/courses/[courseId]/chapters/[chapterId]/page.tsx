import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ChapterView, chapterPath } from "@/features/chapters";
import { getChapter } from "@/features/chapters/server";
import { WithSourcePane } from "@/features/courses";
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
  return (
    <WithSourcePane courseId={courseId}>
      <div className="min-w-0 flex-1 overflow-y-auto">
        <ChapterView courseId={courseId} chapter={chapter} />
      </div>
    </WithSourcePane>
  );
}

import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { chapterPath } from "@/features/chapters";
import { planPath } from "@/features/plan";
import { QuickQuestions, sessionPath } from "@/features/session";
import { getOpenSession, getSessionQuestions } from "@/features/session/server";
import { requireUser } from "@/lib/auth/user";

export const metadata: Metadata = {
  title: "Session",
};

export default async function SessionPage({
  params,
}: PageProps<"/courses/[courseId]/session">) {
  const { courseId } = await params;
  await requireUser(sessionPath(courseId));
  const session = await getOpenSession(courseId);
  if (!session) redirect(planPath(courseId));
  if (session.chapterId) redirect(chapterPath(courseId, session.chapterId));
  const questions = await getSessionQuestions(courseId, session.id);
  if (!questions) notFound();
  return <QuickQuestions courseId={courseId} session={questions} />;
}

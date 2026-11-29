import Link from "next/link";
import type { StudyState } from "@/features/study/types";

/**
 * The Course home's one status line, such as `30 days left · 28% of your
 * plan learned · Last mock 62%`, leaving out the parts it lacks. Without an
 * exam date it starts with a link to the Brief to set one.
 */
export function CourseStatusLine({
  state,
  briefHref,
}: {
  state: Pick<StudyState, "progress" | "examDate" | "lastMockPercent">;
  briefHref: string;
}) {
  const { learned, total, daysLeft } = state.progress;
  const parts = [
    ...(daysLeft === null
      ? []
      : [
          daysLeft === 0
            ? "Exam today"
            : `${daysLeft} ${daysLeft === 1 ? "day" : "days"} left`,
        ]),
    ...(total === 0
      ? []
      : [`${Math.round((learned / total) * 100)}% of your plan learned`]),
    ...(state.lastMockPercent === null
      ? []
      : [`Last mock ${state.lastMockPercent}%`]),
  ];
  const noDate = state.examDate === null;
  if (parts.length === 0 && !noDate) return null;
  return (
    <p className="flex flex-wrap items-baseline gap-x-2">
      {noDate && (
        <Link href={briefHref} className="underline underline-offset-4">
          Set your exam date
        </Link>
      )}
      {noDate && parts.length > 0 && <span aria-hidden>·</span>}
      {parts.length > 0 && <span>{parts.join(" · ")}</span>}
    </p>
  );
}

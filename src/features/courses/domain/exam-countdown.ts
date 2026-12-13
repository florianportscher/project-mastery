import { localDay } from "@/lib/time-zone";

const DAY_MS = 86_400_000;

/**
 * What a Course card says about the exam: the date and the days left, "Exam
 * today" on the day, "Exam was on …" after it, "No exam date" without one.
 * Days count on the calendar date in `timeZone` (UTC without one), the same
 * day function as the study plan's.
 */
export function examCountdown(
  examDate: string | null,
  now: Date,
  timeZone?: string,
): string {
  if (!examDate) return "No exam date";
  const date = new Date(`${examDate}T00:00:00Z`);
  const label = date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
  const today = Date.parse(`${localDay(now, timeZone)}T00:00:00Z`);
  const left = Math.round((date.getTime() - today) / DAY_MS);
  if (left < 0) return `Exam was on ${label}`;
  if (left === 0) return `${label} · Exam today`;
  return `${label} · ${left} ${left === 1 ? "day" : "days"} left`;
}

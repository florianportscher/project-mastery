const DAY_MS = 86_400_000;

/**
 * What a Course card says about the exam: the date and the days left, "Exam
 * today" on the day, "Exam was on …" after it, "No exam date" without one.
 * Days count in UTC, as the study plan's do.
 */
export function examCountdown(examDate: string | null, now: Date): string {
  if (!examDate) return "No exam date";
  const date = new Date(`${examDate}T00:00:00Z`);
  const label = date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
  const today = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
  );
  const left = Math.round((date.getTime() - today) / DAY_MS);
  if (left < 0) return `Exam was on ${label}`;
  if (left === 0) return `${label} · Exam today`;
  return `${label} · ${left} ${left === 1 ? "day" : "days"} left`;
}

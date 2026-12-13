/** The cookie in which the browser reports the Student's time zone. */
export const TIME_ZONE_COOKIE = "tz";

const UTC = "UTC";

/** The zone name when the runtime knows it, else UTC (also for no name). */
export function validTimeZone(name: string | null | undefined): string {
  if (!name) return UTC;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: name });
    return name;
  } catch {
    return UTC;
  }
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function parts(instant: Date, timeZone: string): Record<string, number> {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    formatters.set(timeZone, f);
  }
  return Object.fromEntries(
    f.formatToParts(instant).map((p) => [p.type, Number(p.value)]),
  );
}

/**
 * The calendar date, as YYYY-MM-DD, that an instant falls on in a time zone.
 * The one day function: the Course card and the study plan both count days
 * with it. Without a zone it is the UTC date.
 */
export function localDay(
  instant: string | Date,
  timeZone: string = UTC,
): string {
  const p = parts(new Date(instant), timeZone);
  const pad = (n: number | undefined, width: number) =>
    String(n).padStart(width, "0");
  return `${pad(p.year, 4)}-${pad(p.month, 2)}-${pad(p.day, 2)}`;
}

const DAY_MS = 86_400_000;

/** The calendar date `days` after a YYYY-MM-DD date. */
export function addDays(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

/** How many days lie from one YYYY-MM-DD date to another. */
export function daysBetween(from: string, to: string): number {
  return Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS,
  );
}

/** The instant a calendar date starts at in a time zone (its local midnight). */
export function localDayStart(day: string, timeZone: string = UTC): Date {
  const wall = Date.parse(`${day}T00:00:00Z`);
  const offsetAt = (instant: number) => {
    const p = parts(new Date(instant), timeZone);
    return (
      Date.UTC(p.year!, p.month! - 1, p.day!, p.hour, p.minute, p.second) -
      Math.floor(instant / 1000) * 1000
    );
  };
  const first = wall - offsetAt(wall);
  return new Date(wall - offsetAt(first));
}

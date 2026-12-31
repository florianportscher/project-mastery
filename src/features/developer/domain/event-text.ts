import { z } from "zod";
import type { CallRecord, EventRecord } from "@/features/developer/types";

/** A name from the code as words: "parse_started", "toRead" as "to read". */
function words(name: string): string {
  return name
    .replaceAll("_", " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase();
}

/** The same as a title: "Parse started". */
export function title(name: string): string {
  const text = words(name);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const RUN_TITLES: Record<string, { of: string; gone: string }> = {
  parse: { of: "Parse of", gone: "a deleted material" },
  prepare: { of: "Preparation of", gone: "a deleted course" },
  session: { of: "Planning of", gone: "a deleted course" },
  topic: { of: "Learning a topic of", gone: "a deleted course" },
  question: { of: "Questions about a topic of", gone: "a deleted course" },
};

/** What a run is called: the kind of work and what it worked on. */
export function runTitle({
  kind,
  name,
}: {
  kind: string;
  name: string | null;
}): string {
  const { of, gone } = RUN_TITLES[kind] ?? {
    of: `${title(kind)} of`,
    gone: "something deleted",
  };
  return `${of} ${name ?? gone}`;
}

const pagesReadSchema = z.object({
  pages: z.array(
    z.object({
      page: z.number(),
      units: z.number().optional(),
      skipped: z.string().optional(),
    }),
  ),
});

/** What an event's data says, in one line; empty when it has none. */
export function eventDetails({
  type,
  data,
}: Pick<EventRecord, "type" | "data">): string {
  if (type === "pages_read") {
    const read = pagesReadSchema.safeParse(data);
    if (read.success) {
      return read.data.pages
        .map(({ page, units, skipped }) =>
          skipped
            ? `page ${page}: skipped, ${skipped}`
            : `page ${page}: ${units} ${units === 1 ? "unit" : "units"}`,
        )
        .join(" · ");
    }
  }
  if (data === null || typeof data !== "object" || Array.isArray(data)) {
    return "";
  }
  return Object.entries(data)
    .filter(
      ([, value]) =>
        value !== null && !(Array.isArray(value) && value.length === 0),
    )
    .map(
      ([key, value]) =>
        `${words(key)}: ${typeof value === "string" ? value : JSON.stringify(value)}`,
    )
    .join(" · ");
}

/** How long a call took, or that it has not ended. */
export function durationText({
  startedAt,
  finishedAt,
}: Pick<CallRecord, "startedAt" | "finishedAt">): string {
  if (finishedAt === null) return "not finished";
  const seconds =
    (new Date(finishedAt).getTime() - new Date(startedAt).getTime()) / 1000;
  return `${seconds.toFixed(1)} s`;
}

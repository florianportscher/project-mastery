import { percent } from "@/features/study/ai/context";

const isEmpty = (value: unknown) =>
  value === null ||
  value === undefined ||
  value === "" ||
  (Array.isArray(value) && value.length === 0);

const keyCount = (value: unknown) =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? Object.keys(value).length
    : -1;

/** `top`: a field of the result itself keeps an empty list or text, which says "none". */
function lean(value: unknown, top = false): unknown {
  if (Array.isArray(value)) {
    return value.filter((item) => item !== null).map((item) => lean(item));
  }
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, item]) => {
      const kept = lean(item);
      // An object left empty only because its fields were dropped goes too.
      const emptied = keyCount(kept) === 0 && keyCount(item) > 0;
      return kept === null ||
        kept === undefined ||
        emptied ||
        (!top && isEmpty(kept))
        ? []
        : [[key, kept]];
    }),
  );
}

/**
 * What the model reads of a tool's result: no null, empty list or empty
 * text below the top level, so a call sends nothing to skip. A top-level
 * empty list, such as no Problems found, stays; `0` and `false` stay. The
 * stored result, which the Chat shows, is unchanged.
 */
export function leanResult(output: unknown): { type: "json"; value: never } {
  return { type: "json", value: lean(output, true) as never };
}

/**
 * `getTopic`'s result for the model: each KC's `recallToday` as `recall`, a
 * percentage as in the context, and no chunk id on its sources (their link
 * opens the page, and no tool takes a chunk id).
 */
export function leanTopic(output: unknown) {
  const topic = output as { kcs?: Array<Record<string, unknown>> };
  const kcs = topic.kcs?.map(({ recallToday, sources, ...kc }) => ({
    ...kc,
    recall: typeof recallToday === "number" ? percent(recallToday) : null,
    sources: (sources as Array<Record<string, unknown>> | undefined)?.map(
      (source) =>
        Object.fromEntries(
          Object.entries(source).filter(([key]) => key !== "chunkId"),
        ),
    ),
  }));
  return leanResult({ ...topic, kcs });
}

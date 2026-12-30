import type { Json } from "@/lib/supabase/database.types";

type JsonObject = { [key: string]: Json | undefined };

const isObject = (value: Json | undefined): value is JsonObject =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const unitLabel = (value: Json): string | null =>
  isObject(value) && typeof value.label === "string" ? value.label : null;

/** A labelled piece of a structured answer, such as a unit of a page. */
export type AnswerItem = { label: string; value: Json; covered: boolean };

/**
 * A structured answer taken apart by what may be read without a click: only
 * items whose label is in `open`, and headings before them. The rest is
 * covered, since any other field can tell what a solution or an old exam
 * holds, and so can the next task's answer, whose fields nobody listed here.
 */
export function splitAnswer(
  value: Json,
  open: ReadonlySet<string>,
): { items: AnswerItem[]; rest: Json | null } {
  if (!isObject(value)) return { items: [], rest: value };
  const items: AnswerItem[] = [];
  const rest: JsonObject = {};
  for (const [key, field] of Object.entries(value)) {
    const isLabelled =
      Array.isArray(field) &&
      field.length > 0 &&
      field.every((item) => unitLabel(item) !== null);
    if (!isLabelled) {
      rest[key] = field;
      continue;
    }
    // From the end: a heading goes with what follows it.
    let covered = true;
    const list = field.toReversed().map((item): AnswerItem => {
      const label = unitLabel(item) ?? "";
      if (label !== "heading") covered = !open.has(label);
      return { label, value: item, covered };
    });
    items.push(...list.toReversed());
  }
  return { items, rest: Object.keys(rest).length > 0 ? rest : null };
}

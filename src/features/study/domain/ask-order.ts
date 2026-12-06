/**
 * The keys of `ask`'s input in schema order. The model writes a call's
 * arguments in this order, so each part's `expected` comes before the part
 * it grades and the case after the parts. Message parts are stored as jsonb,
 * which reorders keys shortest first; with `expected` late or missing in past
 * calls, the model dropped it in 3 of 5 replays (#534).
 */
const ASK_KEYS = ["leadIn", "parts", "prompt", "problemId"];
const PART_KEYS = ["expected", "form", "options", "prompt", "kcId"];

/** `record` with the keys of `order` first, in that order, then the rest. */
function ordered(
  record: Record<string, unknown>,
  order: string[],
): Record<string, unknown> {
  const rest = Object.keys(record).filter((key) => !order.includes(key));
  return Object.fromEntries(
    [...order.filter((key) => key in record), ...rest].map((key) => [
      key,
      record[key],
    ]),
  );
}

/** An `ask` call's input with its arguments back in schema order. */
export function askInSchemaOrder(input: unknown): unknown {
  if (typeof input !== "object" || input === null) return input;
  const record = ordered(input as Record<string, unknown>, ASK_KEYS);
  if (Array.isArray(record.parts)) {
    record.parts = record.parts.map((part) =>
      typeof part === "object" && part !== null
        ? ordered(part as Record<string, unknown>, PART_KEYS)
        : part,
    );
  }
  return record;
}

/**
 * Answers in the form `=== NAME ===` and the text that follows. Unlike JSON,
 * it survives LaTeX, whose backslashes JSON would eat.
 */

/** The text under a name, or "" when the answer has no such part. */
export function block(text: string, name: string): string {
  const parts = text
    .replaceAll("\r", "")
    .split(/^={3,}[ \t]*(.+?)[ \t]*={3,}[ \t]*$/m);
  for (let i = 1; i < parts.length; i += 2) {
    if (parts[i]!.trim().toLowerCase() === name.toLowerCase()) {
      return parts[i + 1]!.trim();
    }
  }
  return "";
}

/** `key: value` lines; a value runs on until the next of the keys. */
export function fields<Key extends string>(
  body: string,
  keys: readonly Key[],
): Partial<Record<Key, string>> {
  const start = new RegExp(
    `^[\\s*_-]*(${keys.join("|")})[*_]*\\s*:[*_]*\\s*`,
    "i",
  );
  const found: Partial<Record<Key, string>> = {};
  let current: Key | undefined;
  for (const line of body.split("\n")) {
    const match = start.exec(line);
    if (match) {
      current = keys.find((key) => key === match[1]!.toLowerCase());
      if (current) found[current] = line.slice(match[0].length);
    } else if (current) {
      found[current] += `\n${line}`;
    }
  }
  for (const key of keys) {
    if (found[key] !== undefined) found[key] = found[key].trim();
  }
  return found;
}

/** Whether a field says that there is nothing, such as "-" or "None, it works". */
export const isNone = (text: string | undefined) =>
  !text ||
  /^\W*(none|nothing|no)?\W*$/i.test(text) ||
  /^\W*none\s*[.,;:(–-]/i.test(text);

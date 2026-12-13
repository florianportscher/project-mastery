/**
 * The marks of a chapter's last change: the words of its text that differ
 * from the text before. Words are split at white space, which stays with the
 * word before it.
 */

/** A run of the text, marked when its words are new. */
export type MarkedRun = { text: string; changed: boolean };

/** Above this many word pairs, the whole differing middle is marked. */
const MOST_PAIRS = 4_000_000;

const words = (text: string) => text.match(/\S+\s*|\s+/g) ?? [];

export function markedRuns(before: string, text: string): MarkedRun[] {
  const old = words(before);
  const now = words(text);
  const same = (a: string, b: string) => a.trimEnd() === b.trimEnd();

  let start = 0;
  while (
    start < old.length &&
    start < now.length &&
    same(old[start]!, now[start]!)
  )
    start += 1;
  let end = 0;
  while (
    end < old.length - start &&
    end < now.length - start &&
    same(old[old.length - 1 - end]!, now[now.length - 1 - end]!)
  )
    end += 1;

  const oldMiddle = old.slice(start, old.length - end);
  const middle = now.slice(start, now.length - end);
  const changed = kept(oldMiddle, middle, same).map((k) => !k);
  const flags = [
    ...Array<boolean>(start).fill(false),
    ...changed,
    ...Array<boolean>(end).fill(false),
  ];

  const runs: MarkedRun[] = [];
  now.forEach((word, index) => {
    const last = runs.at(-1);
    if (last && last.changed === flags[index]) last.text += word;
    else runs.push({ text: word, changed: flags[index]! });
  });
  return runs;
}

/** For each word of `now`, whether it is in a longest common run with `old`. */
function kept(
  old: readonly string[],
  now: readonly string[],
  same: (a: string, b: string) => boolean,
): boolean[] {
  if (old.length * now.length > MOST_PAIRS) return now.map(() => false);
  const width = now.length + 1;
  const lengths = new Uint32Array((old.length + 1) * width);
  for (let i = old.length - 1; i >= 0; i -= 1) {
    for (let j = now.length - 1; j >= 0; j -= 1) {
      lengths[i * width + j] = same(old[i]!, now[j]!)
        ? lengths[(i + 1) * width + j + 1]! + 1
        : Math.max(lengths[(i + 1) * width + j]!, lengths[i * width + j + 1]!);
    }
  }
  const result = now.map(() => false);
  let [i, j] = [0, 0];
  while (i < old.length && j < now.length) {
    if (same(old[i]!, now[j]!)) {
      result[j] = true;
      i += 1;
      j += 1;
    } else if (lengths[(i + 1) * width + j]! >= lengths[i * width + j + 1]!) {
      i += 1;
    } else {
      j += 1;
    }
  }
  return result;
}

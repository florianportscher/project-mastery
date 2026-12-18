"use client";

import { DevText } from "@/features/dev-inspector/components/dev-text";
import { Fold } from "@/features/dev-inspector/components/fold";
import { Verdict, VERDICTS } from "@/features/dev-inspector/components/verdict";

/** `workedOut` as "Worked out". */
const label = (key: string) => {
  const words = key
    .replace(/_/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isEmpty = (value: unknown) =>
  value === null ||
  value === undefined ||
  value === "" ||
  (Array.isArray(value) && value.length === 0);

/** The fields of a list of small records, which reads best as a table. */
function shortKeys(list: unknown[]): string[] | null {
  const small = list.every(
    (v) =>
      isRecord(v) &&
      Object.values(v).every(
        (x) => x === null || (typeof x !== "object" && String(x).length <= 50),
      ),
  );
  return small
    ? [...new Set((list as object[]).flatMap((v) => Object.keys(v)))]
    : null;
}

/** Code the answer holds, which Markdown would garble. */
const CODE_KEYS = new Set(["program"]);

/**
 * A model's JSON answer for a person: fields with their names in words,
 * texts rendered, lists as numbered cards.
 */
export function ValueView({ value, name }: { value: unknown; name?: string }) {
  if (isEmpty(value))
    return <span className="text-sm text-muted-foreground">none</span>;
  if (typeof value === "string") {
    if (name && CODE_KEYS.has(name))
      return (
        <pre className="overflow-x-auto rounded bg-background/60 p-2 font-mono text-xs whitespace-pre-wrap">
          {value}
        </pre>
      );
    return value in VERDICTS ? (
      <Verdict value={value} />
    ) : (
      <DevText>{value}</DevText>
    );
  }
  if (Array.isArray(value)) {
    if (value.every((v) => !isRecord(v) && !Array.isArray(v)))
      return value.some((v) => typeof v === "string" && v.length > 24) ? (
        <ul className="list-disc space-y-1 pl-5">
          {value.map((v, i) => (
            <li key={i}>
              <ValueView value={v} />
            </li>
          ))}
        </ul>
      ) : (
        <span className="text-sm">{value.map(String).join(", ")}</span>
      );
    const right = value.filter((v) => isRecord(v) && v.verdict === "right");
    if (value.length > 5 && right.length > 1 && right.length < value.length)
      return (
        <div className="space-y-2">
          <ValueView value={value.filter((v) => !right.includes(v))} />
          <Fold
            summary={
              <span className="text-sm">{right.length} more, all right</span>
            }
          >
            <div className="pt-2">
              <ValueView value={right} />
            </div>
          </Fold>
        </div>
      );
    const keys = shortKeys(value);
    if (keys)
      return (
        <table className="text-left text-sm">
          <thead className="text-xs text-muted-foreground">
            <tr>
              {keys.map((key) => (
                <th key={key} className="pr-5 font-normal">
                  {label(key)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {value.map((row: Record<string, unknown>, i) => (
              <tr key={i} className="align-top">
                {keys.map((key) => (
                  <td key={key} className="pr-5">
                    <ValueView value={row[key]} name={key} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      );
    return (
      <ol className="space-y-2">
        {value.map((v, i) => (
          <li
            key={i}
            className="flex gap-2 rounded-md border bg-background/60 p-2"
          >
            <span className="w-5 shrink-0 text-right text-xs leading-6 text-muted-foreground tabular-nums">
              {i + 1}
            </span>
            <div className="min-w-0 flex-1">
              <ValueView value={v} />
            </div>
          </li>
        ))}
      </ol>
    );
  }
  if (isRecord(value)) {
    const entries = Object.entries(value);
    const none = entries.filter(([, v]) => isEmpty(v)).map(([k]) => label(k));
    return (
      <div className="space-y-1.5">
        <dl className="grid grid-cols-[minmax(5rem,max-content)_minmax(0,1fr)] gap-x-3 gap-y-1.5">
          {entries
            .filter(([, v]) => !isEmpty(v))
            .map(([key, v]) => (
              <div key={key} className="contents">
                <dt className="text-xs leading-6 text-muted-foreground">
                  {label(key)}
                </dt>
                <dd className="min-w-0">
                  <ValueView value={v} name={key} />
                </dd>
              </div>
            ))}
        </dl>
        {none.length > 0 && (
          <p className="text-xs text-muted-foreground">
            Empty: {none.join(", ")}
          </p>
        )}
      </div>
    );
  }
  return <span className="text-sm">{String(value)}</span>;
}

import { Covered } from "@/components/covered";
import { Markdown } from "@/components/markdown";
import { title } from "@/features/developer/domain/event-text";
import { labelOf } from "@/features/developer/domain/contents";
import { COVERED_LABELS } from "@/features/ingestion";
import type { Json } from "@/lib/supabase/database.types";

/**
 * Structured output as a person reads it: fields with their names, lists as
 * lists, text as Markdown. Whatever carries the label of a solution or an
 * exercise is covered.
 */
export function Value({ value }: { value: Json | undefined }) {
  if (value === null || value === undefined || value === "") {
    return <span className="text-muted-foreground">none</span>;
  }
  if (typeof value === "string") {
    return /[\n$*#]/.test(value) ? (
      <Markdown className="min-w-0 [&_h1]:text-lg [&_h2]:text-base [&_h3]:text-base">
        {value}
      </Markdown>
    ) : (
      <span className="break-words">{value}</span>
    );
  }
  if (typeof value !== "object") return <span>{String(value)}</span>;
  if (Array.isArray(value)) {
    if (value.length === 0) {
      return <span className="text-muted-foreground">none</span>;
    }
    return (
      <ol className="flex min-w-0 flex-col gap-3">
        {value.map((item, index) => (
          <li key={index} className="min-w-0 border-l-2 pl-3">
            <Item value={item} />
          </li>
        ))}
      </ol>
    );
  }
  const fields = Object.entries(value);
  const facts = fields.filter(isShort);
  return (
    <div className="flex min-w-0 flex-col gap-2">
      {facts.length > 0 && (
        <p className="text-xs break-words text-muted-foreground">
          {facts
            .map(([key, item]) => `${title(key)}: ${shortText(item)}`)
            .join(" · ")}
        </p>
      )}
      {fields
        .filter((field) => !isShort(field))
        .map(([key, item]) => (
          <div key={key} className="flex min-w-0 flex-col gap-1">
            <span className="text-xs text-muted-foreground">{title(key)}</span>
            <Value value={item} />
          </div>
        ))}
    </div>
  );
}

/** Whether a field fits on one line with others: a number, a word, nothing. */
function isShort([key, value]: [string, Json | undefined]): boolean {
  if (key === "markdown") return false;
  if (typeof value === "string") return /^[^\n$*#]{0,30}$/.test(value);
  if (Array.isArray(value)) return value.length === 0;
  return typeof value !== "object" || value === null;
}

function shortText(value: Json | undefined): string {
  if (typeof value === "boolean") return value ? "yes" : "no";
  if (typeof value === "number") return String(value);
  return typeof value === "string" && value ? value : "none";
}

function Item({ value }: { value: Json }) {
  const label = labelOf(value);
  return label !== null && COVERED_LABELS.has(label) ? (
    <Covered what={title(label)}>
      <Value value={value} />
    </Covered>
  ) : (
    <Value value={value} />
  );
}

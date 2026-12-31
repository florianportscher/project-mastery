import type { ReactNode } from "react";
import { Exact, Folded } from "@/features/developer/components/folded";
import { SentText } from "@/features/developer/components/sent-text";
import { Value } from "@/features/developer/components/value";
import { title } from "@/features/developer/domain/event-text";
import type { ContentPart } from "@/lib/ai/recorded-call";
import type { Json } from "@/lib/supabase/database.types";

/** Longer code output starts folded. */
const OPEN_CHARS = 1_500;

type Names = Record<string, string>;

/** Any part of what a call was sent or answered. It covers nothing itself. */
export function Part({
  part,
  names,
  results,
}: {
  part: ContentPart;
  names: Names;
  /** What tools gave, by the ids of their calls. */
  results?: ReadonlyMap<string, ContentPart & { kind: "tool-result" }>;
}): ReactNode {
  switch (part.kind) {
    case "file":
      return (
        <p className="w-fit rounded-md border px-2 py-1 text-xs text-muted-foreground">
          File: {part.mediaType}
          {part.bytes !== null && `, ${Math.ceil(part.bytes / 1024)} KB`}
        </p>
      );
    case "value":
      return <Value value={part.value} names={names} />;
    case "text":
      return <SentText>{part.text}</SentText>;
    case "tool-call":
      return (
        <ToolCall
          name={part.name}
          input={part.input}
          result={results && (results.get(part.id) ?? null)}
        />
      );
    case "tool-result":
      return <ToolResult name={part.name} output={part.output} />;
    default:
      return <Exact>{part.text}</Exact>;
  }
}

const isFields = (value: Json): value is { [key: string]: Json | undefined } =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** What the model asked a tool for, with the result right below. */
function ToolCall({
  name,
  input,
  result,
}: {
  name: string;
  input: Json;
  /** Null when no later call was sent one. */
  result?: (ContentPart & { kind: "tool-result" }) | null;
}) {
  const code = isFields(input) && typeof input.code === "string" && input.code;
  return (
    <div className="flex min-w-0 flex-col gap-2 rounded-lg border-l-4 border-amber-500 bg-amber-500/10 p-3">
      <p className="text-xs font-medium">Asks the tool {name || "?"}</p>
      {code ? <Exact>{code}</Exact> : <Value value={input} />}
      {result && <ToolResult name={name} output={result.output} />}
      {result === null && (
        <p className="text-xs text-muted-foreground">
          The record holds no result: no later call was sent one.
        </p>
      )}
    </div>
  );
}

function ToolResult({ name, output }: { name: string; output: Json }) {
  const text = typeof output === "string" ? output : null;
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-md border bg-background p-3">
      <p className="text-xs font-medium">{title(name || "tool")} gave back</p>
      {text === null ? (
        <Value value={output} />
      ) : name !== "python" ? (
        <SentText>{text}</SentText>
      ) : text.length > OPEN_CHARS ? (
        <Folded title={`${text.slice(0, 80)}…`}>
          <Exact>{text}</Exact>
        </Folded>
      ) : (
        <Exact>{text}</Exact>
      )}
    </div>
  );
}

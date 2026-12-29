import type { ReactNode } from "react";
import { Covered } from "@/components/covered";
import { LocalTime } from "@/components/local-time";
import { PageFrame } from "@/components/page-frame";
import { BackLink } from "@/features/developer/components/back-link";
import { Section } from "@/features/developer/components/section";
import { Value } from "@/features/developer/components/value";
import {
  answerParts,
  requestSettings,
  sentMessages,
  splitAnswer,
  type ContentPart,
} from "@/features/developer/domain/contents";
import {
  costLine,
  exactCostText,
  gatewayCostText,
} from "@/features/developer/domain/costs";
import { durationText, title } from "@/features/developer/domain/event-text";
import type { CallDetail, CallRecord } from "@/features/developer/types";
import { OPEN_LABELS } from "@/features/ingestion";
import type { Json } from "@/lib/supabase/database.types";
import { DEVELOPER_PATH, runPath } from "@/lib/developer-paths";

/** One AI call: its settings and cost, what went in and what came out. */
export function CallView({
  detail: { call, contents },
}: {
  detail: CallDetail;
}) {
  return (
    <PageFrame
      variant="wide"
      eyebrow={
        call.runId ? (
          <BackLink href={runPath(call.runId)} label="Run" />
        ) : (
          <BackLink href={DEVELOPER_PATH} label="Developer view" />
        )
      }
      title={`AI call: ${call.task}`}
      description={
        <>
          {call.modelId} · <LocalTime at={call.startedAt} />
        </>
      }
    >
      {call.failure && (
        <p role="alert" className="text-sm break-words text-destructive">
          {call.failure}
        </p>
      )}
      <Facts call={call} />
      {contents ? (
        <Contents
          {...contents}
          finished={call.finishedAt !== null}
          valid={call.failure === null}
        />
      ) : (
        <p className="text-sm text-muted-foreground">
          What went in and came out is gone: its material or course was deleted,
          or it could not be stored.
        </p>
      )}
    </PageFrame>
  );
}

function Facts({ call }: { call: CallRecord }) {
  const facts: Array<[string, ReactNode]> = [
    ["Effort", call.effort ?? "not set"],
    ["Prompt version", call.promptVersion ?? "none"],
    ["App version", call.appCommit?.slice(0, 7) ?? "local"],
    ["Took", durationText(call)],
    ["Ended with", call.finishReason ?? "nothing"],
    [
      "Tokens in",
      `${call.inputTokens}, ${call.cachedInputTokens} of them cached`,
    ],
    [
      "Tokens out",
      `${call.outputTokens}, ${call.reasoningTokens} of them reasoning`,
    ],
    [
      "Our cost",
      `${exactCostText(call.costUsd)}${call.estimated ? ", from estimated tokens" : ""}`,
    ],
    ["Gateway's cost", gatewayCostText(costLine(call.id, [call]))],
  ];
  return (
    <dl
      aria-label="Facts"
      className="grid grid-cols-2 gap-x-6 gap-y-3 rounded-xl border bg-card p-4 text-sm sm:grid-cols-3"
    >
      {facts.map(([name, value]) => (
        <div key={name} className="flex min-w-0 flex-col">
          <dt className="text-xs text-muted-foreground">{name}</dt>
          <dd className="break-words tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Contents({
  request,
  response,
  finished,
  valid,
}: {
  request: Json;
  response: Json | null;
  finished: boolean;
  /** Whether the call ended with an answer of the form it asked for. */
  valid: boolean;
}) {
  const { instructions, structured } = requestSettings(request);
  const answer = answerParts(response, { structured });
  return (
    <>
      <Section title="What went in">
        {instructions && (
          <Folded title="Instructions">
            <Exact>{instructions}</Exact>
          </Folded>
        )}
        {/* Course content that nothing has labelled yet. */}
        <Covered what="The course content it was sent">
          <ol aria-label="Messages" className="flex flex-col gap-4">
            {sentMessages(request).map((message, index) => (
              <li key={index} className="flex flex-col gap-3">
                <span className="text-xs text-muted-foreground">
                  {message.role}
                </span>
                {message.parts.map((part, at) => (
                  <Sent key={at} part={part} />
                ))}
              </li>
            ))}
          </ol>
        </Covered>
      </Section>
      <Section title="What came out">
        {answer.length === 0 && (
          <p className="text-sm text-muted-foreground">
            {finished ? "Nothing." : "Nothing yet: the call has not ended."}
          </p>
        )}
        {answer.map((part, index) => (
          <Answered key={index} part={part} valid={valid} />
        ))}
      </Section>
      <Section title="As it was stored">
        <Covered what="The raw record, which can hold solutions,">
          <Exact>{JSON.stringify({ request, response }, null, 2)}</Exact>
        </Covered>
      </Section>
    </>
  );
}

function Sent({ part }: { part: ContentPart }) {
  if (part.kind === "file") {
    const size =
      part.bytes === null ? "" : `, ${Math.ceil(part.bytes / 1024)} KB`;
    return (
      <p className="w-fit rounded-md border px-2 py-1 text-xs text-muted-foreground">
        File: {part.mediaType}
        {size}
      </p>
    );
  }
  return part.kind === "value" ? (
    <Value value={part.value} />
  ) : (
    <Exact>{part.text}</Exact>
  );
}

/** A part of an answer, covered as far as it can tell a solution. */
function Answered({ part, valid }: { part: ContentPart; valid: boolean }) {
  if (part.kind === "reasoning") {
    return (
      <Covered what="Its reasoning">
        <Exact>{part.text}</Exact>
      </Covered>
    );
  }
  if (part.kind !== "value" || !valid) {
    return (
      <Covered
        what={
          valid && part.kind !== "broken"
            ? "Its answer"
            : "An unfinished or invalid answer"
        }
      >
        <Sent part={part} />
      </Covered>
    );
  }
  const { items, rest } = splitAnswer(part.value, OPEN_LABELS);
  return (
    <>
      {items.length > 0 && (
        <ol
          aria-label="Answer"
          className="flex min-w-0 flex-col gap-3 rounded-xl border bg-card p-4 text-sm"
        >
          {items.map(({ label, value, covered }, index) => (
            <li key={index} className="min-w-0">
              {covered ? (
                <Covered what={title(label)}>
                  <Value value={value} />
                </Covered>
              ) : (
                <Value value={value} />
              )}
            </li>
          ))}
        </ol>
      )}
      {rest !== null && (
        <Covered
          what={items.length > 0 ? "The rest of the answer" : "Its answer"}
        >
          <Value value={rest} />
        </Covered>
      )}
    </>
  );
}

function Folded({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="min-w-0 rounded-xl border bg-card text-sm">
      <summary className="cursor-pointer px-4 py-2.5 font-medium">
        {title}
      </summary>
      <div className="border-t p-4">{children}</div>
    </details>
  );
}

/** Text exactly as a model got or wrote it. */
function Exact({ children }: { children: string }) {
  return (
    <pre className="min-w-0 font-mono text-xs leading-relaxed break-words whitespace-pre-wrap">
      {children}
    </pre>
  );
}

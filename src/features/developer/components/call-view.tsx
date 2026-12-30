import type { ReactNode } from "react";
import { Covered } from "@/components/covered";
import { LocalTime } from "@/components/local-time";
import { Markdown } from "@/components/markdown";
import { PageFrame } from "@/components/page-frame";
import { UncoverSwitch } from "@/components/uncover-switch";
import { BackLink } from "@/features/developer/components/back-link";
import { Section } from "@/features/developer/components/section";
import { SentText } from "@/features/developer/components/sent-text";
import { StepFacts } from "@/features/developer/components/step-facts";
import { Value } from "@/features/developer/components/value";
import {
  costLine,
  exactCostText,
  gatewayCostText,
} from "@/features/developer/domain/costs";
import { durationText, title } from "@/features/developer/domain/event-text";
import { readable } from "@/features/developer/domain/prompt-text";
import { splitAnswer } from "@/features/developer/domain/split-answer";
import type { CallDetail, CallRecord } from "@/features/developer/types";
import { OPEN_LABELS } from "@/features/ingestion";
import {
  answerParts,
  requestSettings,
  sentMessages,
  type ContentPart,
} from "@/lib/ai/recorded-call";
import type { Json } from "@/lib/supabase/database.types";
import { DEVELOPER_PATH, runPath } from "@/lib/developer-paths";

/** One AI call: its settings and cost, what went in and what came out. */
export function CallView({
  detail: { call, contents, text, names },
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
      title={text?.title ?? `AI call: ${call.task}`}
      actions={<UncoverSwitch />}
      description={
        <>
          AI call {call.task} · {call.modelId} ·{" "}
          <LocalTime at={call.startedAt} />
        </>
      }
    >
      {call.failure && (
        <p role="alert" className="text-sm break-words text-destructive">
          {call.failure}
        </p>
      )}
      {text && (
        <Section title="What this call is for" description={text.does}>
          <div className="rounded-xl border bg-card p-4">
            <StepFacts {...text} />
          </div>
        </Section>
      )}
      <Facts call={call} />
      {contents ? (
        <Contents
          {...contents}
          names={names}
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
  names,
  finished,
  valid,
}: {
  names: Record<string, string>;
  request: Json;
  response: Json | null;
  finished: boolean;
  /** Whether the call ended with an answer of the form it asked for. */
  valid: boolean;
}) {
  const { instructions, structured } = requestSettings(request);
  const parts = answerParts(response, { structured });
  const reasoning = parts.flatMap((part) =>
    part.kind === "reasoning" ? part.text : [],
  );
  const answer = parts.filter(({ kind }) => kind !== "reasoning");
  return (
    <>
      <Section title="What went in">
        {instructions && (
          <Folded title="Instructions">
            <Markdown className="text-sm">{readable(instructions)}</Markdown>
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
                  <Sent key={at} part={part} names={names} />
                ))}
              </li>
            ))}
          </ol>
        </Covered>
      </Section>
      <Section title="What came out">
        <div className="flex min-w-0 flex-col gap-3 text-sm">
          {reasoning.length > 0 && (
            <Folded title="Reasoning">
              <Covered what="Its reasoning">
                <Exact>{reasoning.join("\n\n")}</Exact>
              </Covered>
            </Folded>
          )}
          {parts.length === 0 && (
            <p className="text-sm text-muted-foreground">
              {finished ? "Nothing." : "Nothing yet: the call has not ended."}
            </p>
          )}
          {answer.map((part, index) => (
            <Answered key={index} part={part} valid={valid} names={names} />
          ))}
        </div>
      </Section>
      <Section title="As it was stored">
        <Folded title="The raw record">
          <Covered what="The raw record, which can hold solutions,">
            <Exact>{JSON.stringify({ request, response }, null, 2)}</Exact>
          </Covered>
        </Folded>
      </Section>
    </>
  );
}

function Sent({
  part,
  names,
}: {
  part: ContentPart;
  names: Record<string, string>;
}) {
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
    <Value value={part.value} names={names} />
  ) : part.kind === "text" ? (
    <SentText>{part.text}</SentText>
  ) : (
    <Exact>{part.text}</Exact>
  );
}

/** A part of an answer, covered as far as it can tell a solution. */
function Answered({
  part,
  valid,
  names,
}: {
  part: ContentPart;
  valid: boolean;
  names: Record<string, string>;
}) {
  if (part.kind !== "value" || !valid) {
    return (
      <Covered
        what={
          valid && part.kind !== "broken"
            ? "Its answer"
            : "An unfinished or invalid answer"
        }
      >
        <Sent part={part} names={names} />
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
                  <Value value={value} names={names} />
                </Covered>
              ) : (
                <Value value={value} names={names} />
              )}
            </li>
          ))}
        </ol>
      )}
      {rest !== null && (
        <Covered
          what={items.length > 0 ? "The rest of the answer" : "Its answer"}
        >
          <Value value={rest} names={names} />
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

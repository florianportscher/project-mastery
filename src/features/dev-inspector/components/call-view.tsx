"use client";

import { type ReactNode, useEffect, useState, useTransition } from "react";
import {
  DevText,
  ExactText,
} from "@/features/dev-inspector/components/dev-text";
import { Fold } from "@/features/dev-inspector/components/fold";
import {
  cents,
  CostBar,
  count,
  ORIGINS,
} from "@/features/dev-inspector/components/origins";
import { ValueView } from "@/features/dev-inspector/components/value-view";
import {
  callName,
  type CallReading,
} from "@/features/dev-inspector/domain/call-reading";
import {
  parsed,
  REDONE_TITLE,
  type PromptPart,
} from "@/features/dev-inspector/domain/prompt-parts";
import {
  loadCallDetail,
  loadCallImages,
} from "@/features/dev-inspector/server/actions";
import { cn } from "@/lib/utils";

/** Parts up to this length stand open. */
const SHORT = 700;

const seconds = ({ startTime, endTime }: CallReading["call"]) =>
  endTime
    ? `${((Date.parse(endTime) - Date.parse(startTime)) / 1000).toFixed(1)} s`
    : null;

const firstLine = (text: string) => {
  const line = text
    .replace(/[#*>`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return line.length > 110 ? `${line.slice(0, 110)}…` : line;
};

/** The images a call was sent, read from Langfuse when they come into view. */
export function CallImages({
  callId,
  ids,
}: {
  callId: string;
  ids?: string[];
}) {
  const [urls, setUrls] = useState<Record<string, string> | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let current = true;
    void loadCallImages({ callId }).then((result) => {
      if (!current) return;
      if (result.ok) setUrls(result.data);
      else setError(result.message);
    });
    return () => {
      current = false;
    };
  }, [callId]);
  if (error)
    return <p className="text-xs text-red-700 dark:text-red-300">{error}</p>;
  if (urls === null)
    return <p className="text-xs text-muted-foreground">Loading images…</p>;

  return (
    <div className="flex flex-wrap gap-2">
      {(ids ?? Object.keys(urls)).map((id, i) =>
        urls[id] ? (
          <a key={id} href={urls[id]} target="_blank" rel="noreferrer">
            {/* eslint-disable-next-line @next/next/no-img-element -- a signed link to Langfuse's store, valid for an hour. */}
            <img
              src={urls[id]}
              alt={`Image ${i + 1} sent to the model`}
              className="h-52 rounded border bg-white object-contain"
            />
          </a>
        ) : null,
      )}
    </div>
  );
}

/** A part as Markdown, or as fields when code sent JSON. */
function PartText({ part }: { part: PromptPart }) {
  const value = parsed(part.text);
  return typeof value === "string" ? (
    <DevText typed={part.origin === "student"}>{value}</DevText>
  ) : (
    <ValueView value={value} />
  );
}

/** Pages one under the other, each under its own line. */
const PAGE = /^### (?=M\d+#\d+ \()/m;

function Part({
  callId,
  part,
  exact,
}: {
  callId: string;
  part: PromptPart;
  exact: boolean;
}) {
  const origin = ORIGINS[part.origin];
  const size =
    part.images.length > 0
      ? `${part.images.length} ${part.images.length === 1 ? "image" : "images"}`
      : `${count(part.text.length)} characters`;
  const pages = exact ? [] : part.text.split(PAGE).filter((p) => p.trim());
  return (
    <Fold
      className={cn(
        "rounded-md border-l-4 px-3 py-2 [&:not([open])>summary_.preview]:block",
        origin.box,
      )}
      open={
        part.origin !== "instructions" &&
        (part.images.length > 0 || part.text.length <= SHORT)
      }
      summary={
        <span className="text-sm">
          <span className="font-medium">{part.title}</span>{" "}
          <span className="text-xs text-muted-foreground">
            {part.title === origin.label ? origin.says : origin.label} · {size}
          </span>
          <span className="preview hidden truncate pl-4 text-xs text-muted-foreground">
            {firstLine(part.text)}
          </span>
        </span>
      }
    >
      <div className="space-y-2 pt-2">
        {part.images.length > 0 && (
          <>
            {part.text && (
              <p className="text-xs text-muted-foreground">Pages {part.text}</p>
            )}
            <CallImages callId={callId} ids={part.images} />
          </>
        )}
        {part.images.length === 0 &&
          (exact ? (
            <ExactText>{part.text}</ExactText>
          ) : pages.length > 1 && PAGE.test(part.text) ? (
            pages.map((page) => {
              const [title = "", ...rest] = page.split("\n");
              return (
                <Fold
                  key={title}
                  summary={<span className="text-xs">{title}</span>}
                >
                  <div className="py-1 pl-4">
                    <DevText>{rest.join("\n")}</DevText>
                  </div>
                </Fold>
              );
            })
          ) : (
            <PartText part={part} />
          ))}
      </div>
    </Fold>
  );
}

/** Everything that went into a call and came out, part by part. */
function CallBody({ reading }: { reading: CallReading }) {
  const [exact, setExact] = useState(false);
  const { call, parts, answer, reasoning } = reading;
  const answerText =
    typeof answer === "string" ? answer : JSON.stringify(answer, null, 2);
  return (
    <div className="space-y-4 pt-3">
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <div className="mr-2 inline-flex overflow-hidden rounded-md border">
          {[false, true].map((value) => (
            <button
              key={String(value)}
              type="button"
              aria-pressed={exact === value}
              onClick={() => setExact(value)}
              className={cn(
                "px-2 py-0.5",
                exact === value ? "bg-foreground text-background" : "",
              )}
            >
              {value ? "Exact text" : "Readable"}
            </button>
          ))}
        </div>
        {[
          call.model,
          `${count(call.inputTokens + call.cachedTokens)} tokens in${call.cachedTokens > 0 ? ` (${count(call.cachedTokens)} cached)` : ""}`,
          `${count(call.outputTokens)} out${call.reasoningTokens ? ` (${count(call.reasoningTokens)} reasoning)` : ""}`,
          call.inputCost !== null &&
            call.outputCost !== null &&
            `${cents(call.inputCost)} in + ${cents(call.outputCost)} out`,
          call.id,
        ]
          .filter((fact) => typeof fact === "string")
          .map((fact) => (
            <span
              key={fact}
              className="rounded bg-muted px-1.5 py-0.5 font-mono text-[0.7rem]"
            >
              {fact}
            </span>
          ))}
      </div>
      {call.statusMessage && (
        <p className="rounded-md border-l-4 border-red-500 bg-red-50 px-3 py-2 text-sm dark:bg-red-950/40">
          {call.statusMessage}
        </p>
      )}
      <section className="space-y-2">
        <h4 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          What went into the model
        </h4>
        {parts.length === 0 && (
          <p className="text-sm text-muted-foreground">No input was traced.</p>
        )}
        {parts.map((part, i) => (
          <Part key={i} callId={call.id} part={part} exact={exact} />
        ))}
      </section>
      <section className="space-y-2">
        <h4 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          What came out
        </h4>
        {reasoning.length > 0 && (
          <Fold
            className={cn(
              "rounded-md border-l-4 px-3 py-2",
              ORIGINS.reasoning.box,
            )}
            summary={
              <span className="text-sm">
                <span className="font-medium">Reasoning</span>{" "}
                <span className="text-xs text-muted-foreground">
                  the model&apos;s own summary of{" "}
                  {count(call.reasoningTokens ?? 0)} tokens of thinking
                </span>
              </span>
            }
          >
            <ol className="list-decimal space-y-1 pt-2 pl-5 text-sm">
              {reasoning.map((thought, i) => (
                <li key={i}>{thought}</li>
              ))}
            </ol>
          </Fold>
        )}
        <div
          className={cn("rounded-md border-l-4 px-3 py-2", ORIGINS.answer.box)}
        >
          <p className="pb-2 text-sm font-medium">Answer</p>
          {answer === null || answer === "" ? (
            <p className="text-sm text-muted-foreground">No answer.</p>
          ) : exact ? (
            <ExactText>{answerText}</ExactText>
          ) : (
            <ValueView value={answer} />
          )}
        </div>
      </section>
    </div>
  );
}

/** One model call of a session: a line to skim, opening to all it read and wrote. */
export function CallCard({
  reading,
  full,
  how,
}: {
  reading: CallReading;
  /** The cost of the session's dearest call: a full bar. */
  full: number;
  /** The link to how this call's step works. */
  how?: ReactNode;
}) {
  const { call, outcome, shares } = reading;
  const { title, does } = callName(call.name);
  const isFailed = call.level === "ERROR";
  const redoneBecause = [
    ...new Set(
      reading.parts.filter((p) => p.title === REDONE_TITLE).map((p) => p.text),
    ),
  ];
  return (
    <Fold
      call
      className={cn(
        "rounded-lg border bg-card px-3 py-2",
        isFailed && "border-red-500",
      )}
      summary={
        <span className="inline-block w-[calc(100%-1.25rem)] space-y-1.5 align-top">
          <span className="flex flex-wrap items-baseline gap-x-2 text-sm">
            <span className="text-xs text-muted-foreground">Model call</span>
            <span className="font-medium">{title}</span>
            {isFailed ? (
              <span className="text-red-700 dark:text-red-300">failed</span>
            ) : (
              outcome && <span>→ {outcome}</span>
            )}
            <span className="ml-auto text-xs text-muted-foreground tabular-nums">
              {[seconds(call), call.cost !== null && cents(call.cost)]
                .filter(Boolean)
                .join(" · ")}
            </span>
            {how}
          </span>
          {redoneBecause.map((reason) => (
            <span key={reason} className="block text-xs">
              <span className="font-medium">Redone, because:</span> {reason}
            </span>
          ))}
          {redoneBecause.length === 0 && (
            <span className="block text-xs text-muted-foreground">{does}</span>
          )}
          <CostBar shares={shares} full={full} className="h-1.5" />
        </span>
      }
    >
      <CallBody reading={reading} />
    </Fold>
  );
}

/** A call of the map build, read from Langfuse when the developer opens it. */
export function CallDetail({ callId }: { callId: string }) {
  const [shown, setShown] = useState<CallReading | string | null>(null);
  const [pending, startTransition] = useTransition();
  if (typeof shown === "string")
    return <span className="text-xs text-red-700">{shown}</span>;
  if (shown) return <CallBody reading={shown} />;
  return (
    <button
      type="button"
      className="text-xs text-muted-foreground underline"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await loadCallDetail({ callId });
          setShown(result.ok ? result.data : result.message);
        })
      }
    >
      {pending ? "Loading…" : "Input and output"}
    </button>
  );
}

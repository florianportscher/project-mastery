import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Section } from "@/features/developer/components/section";
import { StoryDiagram } from "@/features/developer/components/story-diagram";
import { StepFacts } from "@/features/developer/components/step-facts";
import { exactCostText } from "@/features/developer/domain/costs";
import { durationText } from "@/features/developer/domain/event-text";
import type { Run } from "@/features/developer/types";
import { callPath } from "@/lib/developer-paths";
import {
  counted,
  type RunStory,
  type StoryCall,
  type StoryStep,
} from "@/lib/run-story";

/** So many calls are shown at once; more are folded away. */
const OPEN_CALLS = 10;

/** A run explained: a diagram of the whole, then each step with its calls. */
export function StoryView({
  story,
  calls,
}: {
  story: RunStory;
  calls: Run["calls"];
}) {
  return (
    <>
      <Section title="The big picture" description={story.about}>
        <div className="rounded-xl border bg-card p-4">
          <StoryDiagram story={story} />
          <p className="mt-3 text-xs text-muted-foreground">
            Violet is an AI call, gray is our own code. Blue goes in, green is
            stored, dashed is left out. The numbers are those of this run.
          </p>
        </div>
      </Section>
      <Section
        title="Step by step"
        description="Open a call to read what went in and what came out."
      >
        <ol aria-label="Steps" className="flex flex-col gap-4">
          {story.steps.map((step, index) => (
            <li key={step.id}>
              <Step step={step} number={index + 1} calls={calls} />
            </li>
          ))}
        </ol>
      </Section>
    </>
  );
}

function Step({
  step,
  number,
  calls,
}: {
  step: StoryStep;
  number: number;
  calls: Run["calls"];
}) {
  const reused = step.calls.filter((call) => call.reused).length;
  const cost = step.calls.reduce(
    (sum, call) => sum + (call.reused ? 0 : (calls[call.id]?.costUsd ?? 0)),
    0,
  );
  const made = step.calls.length - reused;
  return (
    <section
      id={step.id}
      aria-label={step.title}
      className="flex scroll-mt-4 flex-col gap-4 rounded-xl border bg-card p-4"
    >
      <div className="flex flex-col gap-1">
        <h3 className="flex flex-wrap items-center gap-2 font-medium">
          {number}. {step.title}
          <Badge variant={step.by === "ai" ? "default" : "secondary"}>
            {step.by === "ai" ? "AI" : "Our code"}
          </Badge>
        </h3>
        <p className="max-w-prose text-sm">{step.does}</p>
      </div>
      <StepFacts {...step} />
      <p className="rounded-lg bg-muted/50 px-3 py-2 text-sm">
        <span className="font-medium">In this run:</span>{" "}
        {step.gave ?? "it didn't get that far, or there was nothing to do"}
        {step.calls.length > 0 && (
          <span className="text-muted-foreground">
            {" "}
            · {counted(made, "call")}
            {made > 0 && `, ${exactCostText(cost)}`}
            {reused > 0 && `, ${counted(reused, "stored answer")} used again`}
          </span>
        )}
      </p>
      {step.calls.length > 0 && (
        <details open={step.calls.length <= OPEN_CALLS}>
          <summary className="cursor-pointer text-sm font-medium">
            {counted(step.calls.length, "call")}
          </summary>
          <ul
            aria-label={`Calls of: ${step.title}`}
            className="mt-2 flex flex-col divide-y rounded-lg border"
          >
            {step.calls.map((call) => (
              <li key={call.id}>
                <Call call={call} record={calls[call.id]} />
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function Call({
  call,
  record,
}: {
  call: StoryCall;
  record: Run["calls"][string] | undefined;
}) {
  return (
    <Link
      href={callPath(call.id)}
      className="flex flex-col gap-x-4 gap-y-0.5 px-3 py-2 text-sm transition-colors hover:bg-muted/40 sm:flex-row"
    >
      <span className="min-w-0 flex-1 break-words">
        {call.about}
        {record?.failure && (
          <span className="block text-destructive">{record.failure}</span>
        )}
      </span>
      <span className="min-w-0 break-words sm:w-72">→ {call.gave}</span>
      <span className="shrink-0 text-muted-foreground tabular-nums sm:w-36 sm:text-right">
        {call.reused
          ? "used again"
          : record &&
            `${durationText(record)} · ${exactCostText(record.costUsd)}`}
      </span>
    </Link>
  );
}

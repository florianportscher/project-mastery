import { Badge } from "@/components/ui/badge";
import { ConversationLine } from "@/features/developer/components/conversation-line";
import { MomentsView } from "@/features/developer/components/moments-view";
import { Section } from "@/features/developer/components/section";
import { StoryDiagram } from "@/features/developer/components/story-diagram";
import { StepFacts } from "@/features/developer/components/step-facts";
import { exactCostText } from "@/features/developer/domain/costs";
import type { Run } from "@/features/developer/types";
import {
  counted,
  spanText,
  type RunStory,
  type StoryCall,
  type StoryStep,
} from "@/lib/run-story";

/** So many conversations are shown at once; more are folded away. */
const OPEN_LINES = 10;

const WHO = { ai: "AI", code: "Our code", student: "The student" };

type Record = Pick<Run, "calls" | "conversations">;

/** A run explained: a diagram of the whole, then each step with its calls. */
export function StoryView({
  story,
  record,
}: {
  story: RunStory;
  record: Record;
}) {
  const { steps, moments = [] } = story;
  const withStudent = steps.some(({ by }) => by === "student");
  return (
    <>
      <Section title="The big picture" description={story.about}>
        <div className="rounded-xl border bg-card p-4">
          <StoryDiagram story={story} />
          <p className="mt-3 text-xs text-muted-foreground">
            Violet is an AI call, gray is our own code
            {withStudent && ", orange is what the student does"}. Blue goes in,
            green is {withStudent ? "stored or reached" : "stored"}, dashed is
            left out. The numbers are those of this run.
          </p>
        </div>
      </Section>
      {moments.length > 0 && <MomentsView moments={moments} />}
      <Section
        title="Step by step"
        description="Calls that go on from each other are one conversation. Open one to read it like a chat."
      >
        <ol aria-label="Steps" className="flex flex-col gap-4">
          {steps.map((step, index) => (
            <li key={step.id} className="flex flex-col gap-2">
              {step.part && step.part !== steps[index - 1]?.part && (
                <p className="mt-2 text-sm font-medium text-muted-foreground">
                  {step.part}
                </p>
              )}
              <Step step={step} number={index + 1} record={record} />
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
  record,
}: {
  step: StoryStep;
  number: number;
  record: Record;
}) {
  const reused = step.calls.filter((call) => call.reused).length;
  const cost = step.calls.reduce(
    (sum, call) =>
      sum + (call.reused ? 0 : (record.calls[call.id]?.costUsd ?? 0)),
    0,
  );
  const made = step.calls.length - reused;
  const byId = new Map(step.calls.map((call) => [call.id, call]));
  const conversations = record.conversations.filter(({ calls }) =>
    calls.some((id) => byId.has(id)),
  );
  const order = [...byId.keys()];
  const lines = conversations
    .map((conversation) => ({
      ...conversation,
      own: conversation.calls.flatMap((id) => byId.get(id) ?? []),
    }))
    .toSorted(
      (a, b) => order.indexOf(a.own[0]!.id) - order.indexOf(b.own[0]!.id),
    );
  return (
    <section
      id={step.id}
      aria-label={step.title}
      className="flex scroll-mt-4 flex-col gap-4 rounded-xl border bg-card p-4"
    >
      <div className="flex flex-col gap-1">
        <h3 className="flex flex-wrap items-center gap-2 font-medium">
          {number}. {step.title}
          <Badge
            variant={
              step.by === "ai"
                ? "default"
                : step.by === "code"
                  ? "secondary"
                  : "outline"
            }
          >
            {WHO[step.by]}
          </Badge>
        </h3>
        <p className="max-w-prose text-sm">{step.does}</p>
      </div>
      <StepFacts {...step} />
      <p className="rounded-lg bg-muted/50 px-3 py-2 text-sm break-words">
        <span className="font-medium">In this run:</span>{" "}
        {step.gave ?? "it didn't get that far, or there was nothing to do"}
        {step.calls.length > 0 && (
          <span className="text-muted-foreground">
            {" "}
            · {counted(made, "call")}
            {made > 0 && `, ${exactCostText(cost)}`}
            {reused > 0 && `, ${counted(reused, "stored answer")} used again`}
            {step.waited !== undefined &&
              ` · ${step.waited > 0 ? `the student waited ${spanText(step.waited)} for it` : "nobody waited for it"}`}
          </span>
        )}
      </p>
      {lines.length > 0 && (
        <details open={lines.length <= OPEN_LINES}>
          <summary className="cursor-pointer text-sm font-medium">
            {counted(lines.length, "conversation")}
          </summary>
          <ul
            aria-label={`Conversations of: ${step.title}`}
            className="mt-2 flex flex-col divide-y rounded-lg border"
          >
            {lines.map(({ calls, tools, own }) => (
              <li key={calls[0]}>
                <ConversationLine
                  first={calls[0]!}
                  calls={own.flatMap(({ id }) => record.calls[id] ?? [])}
                  tools={tools
                    .filter(({ call }) => byId.has(call))
                    .map(({ name }) => name)}
                  isReused={own.every((call) => call.reused)}
                >
                  <About first={own[0]!} last={own.at(-1)!} />
                </ConversationLine>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function About({ first, last }: { first: StoryCall; last: StoryCall }) {
  return (
    <>
      <span>→ {last.gave}</span>
      <span className="text-xs text-muted-foreground">{first.about}</span>
    </>
  );
}

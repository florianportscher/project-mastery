import type { ReactNode } from "react";
import {
  CallCard,
  CallImages,
} from "@/features/dev-inspector/components/call-view";
import { DevText } from "@/features/dev-inspector/components/dev-text";
import { Fold } from "@/features/dev-inspector/components/fold";
import { HowThisWorks } from "@/features/dev-inspector/components/how-tutoring-works";
import { Flag } from "@/features/dev-inspector/components/inspector-parts";
import { Verdict } from "@/features/dev-inspector/components/verdict";
import type { LevelChange } from "@/features/dev-inspector/domain/level-replay";
import type { StoryItem } from "@/features/dev-inspector/domain/session-story";
import { callBox } from "@/features/dev-inspector/domain/tutoring-boxes";
import { TUTORING_CHANGES } from "@/features/dev-inspector/domain/tutoring-system";
import { cn } from "@/lib/utils";

/** What the Student did stands to the right in blue, as in a chat. */
function StudentBox({ children }: { children: ReactNode }) {
  return (
    <div className="ml-auto w-fit max-w-[85%] min-w-48 rounded-lg bg-blue-100 px-3 py-2 dark:bg-blue-950">
      {children}
    </div>
  );
}

function ShownBox({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-lg border-2 border-foreground/15 px-3 py-2">
      {children}
    </div>
  );
}

function Title({ who, children }: { who: string; children: ReactNode }) {
  return (
    <p className="pb-1 text-sm">
      <span className="text-xs text-muted-foreground">{who}</span>{" "}
      <span className="font-medium">{children}</span>
    </p>
  );
}

const state = ({ level, due }: LevelChange["before"]) =>
  `${level.replace("_", " ")}${due ? `, due ${due}` : ""}`;

function ItemBody({
  item,
  full,
  sessionDay,
}: {
  item: StoryItem;
  full: number;
  sessionDay: string;
}) {
  switch (item.kind) {
    case "call":
      return (
        <CallCard
          reading={item.reading}
          full={full}
          how={
            <HowThisWorks
              box={callBox(item.reading.call.name)}
              sessionDay={sessionDay}
              changes={TUTORING_CHANGES}
            />
          }
        />
      );
    case "student":
      return (
        <StudentBox>
          <Title who="Student">{item.title}</Title>
          {item.text && <DevText typed>{item.text}</DevText>}
          {item.photosOf && (
            <Fold className="pt-1 text-xs" summary="The photos they handed in">
              <div className="pt-2">
                <CallImages callId={item.photosOf} />
              </div>
            </Fold>
          )}
        </StudentBox>
      );
    case "shown":
      return (
        <ShownBox>
          {item.long ? (
            <Fold
              summary={
                <span className="text-sm">
                  <span className="text-xs text-muted-foreground">
                    Student sees
                  </span>{" "}
                  <span className="font-medium">{item.title}</span>
                </span>
              }
            >
              <div className="pt-2">
                <DevText>{item.text}</DevText>
              </div>
            </Fold>
          ) : (
            <>
              <Title who="Student sees">{item.title}</Title>
              <DevText>{item.text}</DevText>
            </>
          )}
        </ShownBox>
      );
    case "choice":
      return (
        <ShownBox>
          <Title who="Student sees">Quick question</Title>
          <DevText>{item.question}</DevText>
          <ul className="space-y-1 pt-2 text-sm">
            {item.choices.map((choice, i) => (
              <li
                key={i}
                className={cn(
                  "flex items-start gap-2 rounded px-2 py-1",
                  item.chosen === i && "bg-blue-100 dark:bg-blue-950",
                )}
              >
                <span className="w-4 shrink-0">
                  {i === item.right ? "✓" : ""}
                </span>
                <div className="min-w-0 flex-1">
                  <DevText>{choice}</DevText>
                </div>
                {item.chosen === i && (
                  <span className="shrink-0 text-xs">
                    chosen, {i === item.right ? "right" : "wrong"}
                  </span>
                )}
              </li>
            ))}
          </ul>
          {item.chosen === null && (
            <p className="mt-1 rounded bg-blue-100 px-2 py-1 text-sm dark:bg-blue-950">
              Student chose &quot;I don&apos;t know&quot;
            </p>
          )}
          {item.chosen === undefined && (
            <p className="pt-1 text-sm text-muted-foreground">Not answered.</p>
          )}
        </ShownBox>
      );
    case "task": {
      const { task } = item;
      return (
        <ShownBox>
          <Title who="Student sees">
            {task.kind === "exercise"
              ? "A real Exercise"
              : task.kind === "short"
                ? "Short questions"
                : task.kind === "own"
                  ? "Their own exercise"
                  : "A new task"}
            {task.earlier && ", on KCs from an earlier day"}
          </Title>
          <DevText>{task.statement}</DevText>
          {task.unsure && (
            <p className="pt-2">
              <Flag>The AI is unsure of its solution: {task.unsure}</Flag>
            </p>
          )}
          <Fold
            className="mt-2 border-t pt-2"
            summary={
              <span className="text-xs text-muted-foreground">
                Hidden from the Student: {task.steps?.length ?? 0} steps to show
                and the solution
              </span>
            }
          >
            <div className="space-y-3 pt-2">
              <ol className="space-y-1">
                {task.steps?.map((step, i) => (
                  <li key={i} className="flex gap-2 text-sm">
                    <span className="w-14 shrink-0 text-xs leading-6 text-muted-foreground">
                      {step.part ?? ""} step {i + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <DevText>{step.shows}</DevText>
                      <span className="text-xs text-muted-foreground">
                        {item.stepKcs[i]}
                      </span>
                    </div>
                  </li>
                ))}
              </ol>
              {task.finalAnswers.length > 0 && (
                <p className="text-sm">
                  Final results:{" "}
                  {task.finalAnswers
                    .map((a) => `${a.label} = ${a.value}`)
                    .join(" · ")}
                </p>
              )}
              {task.solution && <DevText>{task.solution}</DevText>}
            </div>
          </Fold>
        </ShownBox>
      );
    }
    case "feedback":
      return (
        <ShownBox>
          <Title who="Student sees">{item.title}</Title>
          <ul className="divide-y">
            {item.lines.map((line, i) => (
              <li
                key={i}
                className="grid grid-cols-[8.5rem_minmax(0,1fr)] gap-3 py-2"
              >
                <div className="space-y-1">
                  <Verdict value={line.judgement} />
                  <p className="text-xs text-muted-foreground">{line.where}</p>
                </div>
                <div>
                  {line.reason && <DevText>{line.reason}</DevText>}
                  <p className="text-xs text-muted-foreground">{line.kc}</p>
                </div>
              </li>
            ))}
          </ul>
        </ShownBox>
      );
    case "results":
      return (
        <div className="rounded-lg bg-muted/60 px-3 py-2">
          <Title who="The app">What it counts for</Title>
          <ul className="space-y-1 text-sm">
            {item.results.map((r) => (
              <li key={r.id} className="flex flex-wrap items-baseline gap-2">
                <Verdict value={r.verdict} />
                <span>{r.kc}</span>
                <span className="text-xs text-muted-foreground">
                  {r.disputed
                    ? "disputed by the Student, does not count"
                    : r.change &&
                      `${state(r.change.before)} → ${state(r.change.after)}`}
                </span>
              </li>
            ))}
          </ul>
        </div>
      );
    case "note":
      return <p className="text-sm text-muted-foreground">{item.text}</p>;
  }
}

/** One thing that happened, with the time since the session started. */
export function StoryItemView({
  item,
  since,
  full,
  sessionDay,
}: {
  item: StoryItem;
  since: string | null;
  full: number;
  /** The day the session started, to mark steps changed since. */
  sessionDay: string;
}) {
  return (
    <li
      id={item.id}
      className="scroll-mt-4 rounded-lg target:ring-2 target:ring-yellow-500 target:ring-offset-4 sm:grid sm:grid-cols-[3.25rem_minmax(0,1fr)] sm:gap-2"
    >
      <span className="pt-2.5 text-right font-mono text-[0.7rem] text-muted-foreground">
        {since}
      </span>
      <ItemBody item={item} full={full} sessionDay={sessionDay} />
    </li>
  );
}

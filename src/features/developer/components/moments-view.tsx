import { Section } from "@/features/developer/components/section";
import { cn } from "@/lib/utils";
import { spanText, waitText, type StoryMoment } from "@/lib/run-story";

/** What the Student did, and what they then waited for, as bars. */
export function MomentsView({ moments }: { moments: StoryMoment[] }) {
  const longest = Math.max(
    ...moments.flatMap(({ wait }) => wait?.parts ?? []).map((p) => p.seconds),
  );
  return (
    <Section
      title="What the student did, and how long they waited"
      description={`${waitText(moments)}. What they did in the rest isn't recorded. A bar includes what our code did between the calls, such as running Python.`}
    >
      <ol
        aria-label="Moments"
        className="flex flex-col divide-y rounded-xl border bg-card text-sm"
      >
        {moments.map((moment, index) => (
          <li key={index} className="flex flex-col gap-2 p-4">
            <Moment moment={moment} longest={longest} />
          </li>
        ))}
      </ol>
    </Section>
  );
}

function Moment({
  moment: { did, after, wait, meanwhile },
  longest,
}: {
  moment: StoryMoment;
  longest: number;
}) {
  return (
    <>
      <p className="flex flex-wrap items-baseline justify-between gap-x-4">
        <span>
          <span className="font-medium">{did}</span>
          {after !== null && (
            <span className="text-muted-foreground">
              {" "}
              after {spanText(after)}
            </span>
          )}
        </span>
        <span
          className={
            wait ? "font-medium tabular-nums" : "text-muted-foreground"
          }
        >
          {wait ? `waited ${spanText(wait.seconds)}` : "no waiting"}
        </span>
      </p>
      {meanwhile.length > 0 && (
        <p className="text-muted-foreground">
          The tutor had worked meanwhile, and nobody waited for it:{" "}
          {meanwhile.join(", ")}.
        </p>
      )}
      {wait && wait.parts.length > 0 && (
        <ul className="flex flex-col gap-1">
          {wait.parts.map(({ step, title, seconds }) => (
            <li
              key={step ?? "pause"}
              className="grid grid-cols-[1fr_auto] items-center gap-x-3 sm:grid-cols-[16rem_1fr_auto]"
            >
              {step === null ? (
                <span className="min-w-0 text-muted-foreground">{title}</span>
              ) : (
                <a
                  href={`#${step}`}
                  className="min-w-0 truncate underline-offset-4 hover:underline"
                >
                  {title}
                </a>
              )}
              <span className="order-last col-span-2 h-2 rounded-full bg-muted sm:order-none sm:col-span-1">
                <span
                  className={cn(
                    "block h-full min-w-1 rounded-full",
                    step === null ? "bg-foreground/20" : "bg-violet-500",
                  )}
                  style={{ width: `${(100 * seconds) / longest}%` }}
                />
              </span>
              <span className="w-20 text-right text-muted-foreground tabular-nums">
                {spanText(seconds)}
              </span>
            </li>
          ))}
        </ul>
      )}
      {wait && wait.beside.length > 0 && (
        <p className="text-muted-foreground">
          At the same time, without being waited for: {wait.beside.join(", ")}.
        </p>
      )}
      {wait && (
        <p className="text-muted-foreground">
          {wait.ended
            ? `Then they had ${wait.got.map((got) => (wait.got.length > 1 ? `${got.what} after ${spanText(got.after)}` : got.what)).join(" and ")}.`
            : "The record doesn't say that they got anything: it still runs, or it stopped."}
        </p>
      )}
    </>
  );
}

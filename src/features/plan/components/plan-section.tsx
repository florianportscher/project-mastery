"use client";

import { ChevronDownIcon } from "lucide-react";
import { useId, useState } from "react";
import { Level } from "@/components/level";
import { ListRow } from "@/components/list-row";
import { Button } from "@/components/ui/button";
import type { PlanEntry } from "@/features/plan/domain/plan";

/** How many ideas of a section stay open: the next ones to learn. */
const OPEN = 3;

type Row = { entry: PlanEntry; level: string | undefined; goalAfter: boolean };

/**
 * One section of the plan: its heading, why its ideas stand there, and its
 * ideas in order. Only the next ideas not yet learned are open; the rest
 * unfolds. The goal's line stands after its idea.
 */
export function PlanSection({
  heading,
  why,
  rows,
  goal,
}: {
  heading: string;
  why: string;
  rows: Row[];
  /** What the goal's line says. */
  goal: string;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const next = rows.filter((row) => !row.entry.learned).slice(0, OPEN);
  const shown = open ? rows : next;
  const hidden = rows.length - shown.length;
  const goalHidden =
    rows.some((row) => row.goalAfter) && !shown.some((row) => row.goalAfter);

  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <div className="flex flex-col gap-0.5">
        <h2 id={id} className="text-base font-semibold">
          {heading}
        </h2>
        <p className="text-sm text-muted-foreground">{why}</p>
      </div>
      {shown.length > 0 && (
        <ol className="flex flex-col gap-2">
          {shown.map(({ entry, level, goalAfter }) => (
            <li key={entry.kcId} className="flex flex-col gap-2">
              <ListRow
                title={entry.name}
                meta={
                  <>
                    {level && <Level>{level}</Level>}
                    <span>{entry.reason}</span>
                  </>
                }
              />
              {goalAfter && <GoalLine text={goal} />}
            </li>
          ))}
        </ol>
      )}
      {(hidden > 0 || open) && rows.length > next.length && (
        <Button
          variant="ghost"
          size="sm"
          className="self-start text-muted-foreground"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <ChevronDownIcon
            className={open ? "rotate-180 transition-transform" : ""}
          />
          {open
            ? "Show only the next ideas"
            : `Show all ${rows.length} ideas${goalHidden ? ", with your goal" : ""}`}
        </Button>
      )}
    </section>
  );
}

function GoalLine({ text }: { text: string }) {
  return (
    <p
      role="separator"
      className="border-t-2 border-primary pt-2 pb-1 text-sm font-medium text-primary"
    >
      {text}
    </p>
  );
}

import Link from "next/link";
import { BoxSheet } from "@/features/dev-inspector/components/box-sheet";
import { Fold } from "@/features/dev-inspector/components/fold";
import { ORIGINS } from "@/features/dev-inspector/components/origins";
import { blueprintLink } from "@/features/dev-inspector/domain/blueprint-links";
import { BOXES } from "@/features/dev-inspector/domain/tutoring-boxes";
import { HARNESS_PARTS } from "@/features/dev-inspector/domain/tutoring-harness";
import {
  changesSince,
  type HarnessPart,
  prUrl,
  recentChanges,
  sessionNames,
  type Box,
  type BoxChange,
  type BoxId,
  type CallDescription,
} from "@/features/dev-inspector/domain/tutoring-system";
import { cn } from "@/lib/utils";

const pre =
  "mt-1 max-h-96 overflow-auto rounded bg-muted p-2 text-xs whitespace-pre-wrap";

function Mark({ by }: { by: Box["by"] }) {
  return (
    <span
      className={cn(
        "rounded px-1.5 py-0.5 text-[11px] font-medium",
        by === "ai"
          ? "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-200"
          : "bg-stone-200 text-stone-800 dark:bg-stone-800 dark:text-stone-200",
      )}
    >
      {by === "ai" ? "AI" : "Code"}
    </span>
  );
}

function List({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <Fold summary={title} className="text-sm">
      <ol className="mt-1 list-decimal space-y-1 pl-5">
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ol>
    </Fold>
  );
}

function PrLink({ pr }: { pr: number | null }) {
  if (pr === null) return <span className="text-muted-foreground">no PR</span>;
  return (
    <a href={prUrl(pr)} className="underline" target="_blank" rel="noreferrer">
      #{pr}
    </a>
  );
}

export function CallPanel({ call }: { call: CallDescription }) {
  return (
    <Fold
      summary={<code className="text-sm">{call.name}</code>}
      className="rounded border p-2"
    >
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 text-xs">
        <dt className="text-muted-foreground">Model</dt>
        <dd>{call.model}</dd>
        <dt className="text-muted-foreground">Reasoning</dt>
        <dd>{call.reasoning}</dd>
        <dt className="text-muted-foreground">Tools</dt>
        <dd>{call.tools.length > 0 ? call.tools.join(", ") : "None"}</dd>
      </dl>
      {call.sections.length > 0 && (
        <ul className="mt-2 text-xs">
          {call.sections.map((section) => (
            <li key={section.title}>
              {section.title}:{" "}
              <span className="text-muted-foreground">
                {ORIGINS[section.origin]?.label ?? section.origin}
              </span>
            </li>
          ))}
        </ul>
      )}
      <Fold summary="System prompt" className="mt-2 text-xs">
        <pre className={pre}>{call.instructions}</pre>
      </Fold>
      <Fold summary="Prompt, from a sample input" className="mt-1 text-xs">
        <pre className={pre}>{call.samplePrompt}</pre>
      </Fold>
      <Fold summary="Answer form" className="mt-1 text-xs">
        <pre className={pre}>
          {call.answerForm === null
            ? "Free text"
            : JSON.stringify(call.answerForm, null, 2)}
        </pre>
      </Fold>
    </Fold>
  );
}

/** One step of the session: plain sentences, then the folds, then its calls. */
function BoxPanel({
  id,
  calls,
  changes,
  since,
}: {
  id: BoxId;
  calls: CallDescription[];
  /** This box's change lines, newest first. */
  changes: BoxChange[];
  /** This box's changes since the session the panel was opened from. */
  since: BoxChange[];
}) {
  const box = BOXES[id];
  return (
    <div className="space-y-3">
      {since.length > 0 && (
        <div className="rounded border border-amber-300 bg-amber-50 p-2 text-sm dark:border-amber-800 dark:bg-amber-950">
          <p className="font-medium">
            Changed since this session: it may have run before this change.
          </p>
          <ul className="mt-1 space-y-1">
            {since.map((change) => (
              <li key={`${change.date} ${change.text}`}>
                {change.date}: {change.text} <PrLink pr={change.pr} />
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="text-sm">{box.line}</p>
      {box.plain.map((sentence) => (
        <p key={sentence} className="text-sm text-muted-foreground">
          {sentence}
        </p>
      ))}
      <div className="space-y-1">
        <List title="Rules" items={box.rules} />
        {box.table && (
          <Fold summary="Examples, calculated by the code" className="text-sm">
            <div className="mt-1 overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-muted-foreground">
                    {box.table.head.map((cell) => (
                      <th key={cell} className="pr-3 font-normal">
                        {cell}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {box.table.rows.map((row) => (
                    <tr key={row[0]} className="border-t align-top">
                      {row.map((cell, i) => (
                        <td key={i} className="py-1 pr-3">
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Fold>
        )}
        <List title="When it fails" items={box.failures} />
        <List title="Stored" items={box.stored} />
        <List title="Differences from the blueprint" items={box.differences} />
        {changes.length > 0 && (
          <Fold summary="Changed" className="text-sm">
            <ul className="mt-1 space-y-1">
              {changes.map((change) => (
                <li key={`${change.date} ${change.text}`}>
                  {change.date}: {change.text} <PrLink pr={change.pr} />
                </li>
              ))}
            </ul>
          </Fold>
        )}
      </div>
      <a
        href={blueprintLink(id)}
        target="_blank"
        rel="noreferrer"
        className="block text-xs text-muted-foreground hover:underline"
      >
        How it should work, in the blueprint ↗
      </a>
      {sessionNames(id).length > 0 && (
        <p className="text-xs text-muted-foreground">
          In the code: {sessionNames(id).join(", ")}
        </p>
      )}
      {calls.length > 0 && (
        <div className="space-y-1">
          {calls.map((call) => (
            <CallPanel key={call.name} call={call} />
          ))}
        </div>
      )}
    </div>
  );
}

function BoxCard({
  id,
  open,
  changed,
}: {
  id: BoxId;
  open: boolean;
  changed: boolean;
}) {
  const box = BOXES[id];
  return (
    <Link
      href={`?box=${id}`}
      scroll={false}
      aria-current={open ? "true" : undefined}
      className={cn(
        "block rounded-md border p-3 hover:bg-muted/50",
        box.below && "border-dashed",
        open && "border-foreground bg-muted/50",
      )}
    >
      <span className="flex items-center gap-2">
        <span className="font-medium">{box.title}</span>
        <Mark by={box.by} />
        {changed && (
          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] text-amber-900 dark:bg-amber-950 dark:text-amber-200">
            Changed
          </span>
        )}
      </span>
      <span className="mt-1 block text-sm text-muted-foreground">
        {box.line}
      </span>
    </Link>
  );
}

/**
 * The Student's path through a session as boxes, top to bottom, with the
 * work in the background below the step it prepares, and the latest
 * changes above.
 */
export function SessionView({
  openBox,
  changes,
}: {
  openBox: BoxId | null;
  changes: readonly BoxChange[];
}) {
  const recent = recentChanges(changes);
  const changed = new Set(recent.map((change) => change.box));
  const ids = Object.keys(BOXES) as BoxId[];
  const steps = ids.filter((id) => !BOXES[id].below);
  return (
    <div className="max-w-xl space-y-6">
      <section aria-label="Recently changed" className="space-y-1">
        <h2 className="text-sm font-medium">Recently changed</h2>
        {recent.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No changes since this view started.
          </p>
        ) : (
          <ul className="space-y-1 text-sm">
            {recent.map((change) => (
              <li key={`${change.box} ${change.date} ${change.text}`}>
                <span className="text-muted-foreground">{change.date}</span>{" "}
                {Object.hasOwn(BOXES, change.box) ? (
                  <Link
                    href={`?box=${change.box}`}
                    scroll={false}
                    className="underline"
                  >
                    {BOXES[change.box as BoxId].title}
                  </Link>
                ) : (
                  <Link href="?view=harness" className="underline">
                    {HARNESS_PARTS[change.box as HarnessPart]?.title ??
                      change.box}
                  </Link>
                )}
                : {change.text} <PrLink pr={change.pr} />
              </li>
            ))}
          </ul>
        )}
      </section>
      <ol aria-label="A session" className="space-y-2">
        {steps.map((id) => (
          <li key={id} className="space-y-2">
            <BoxCard id={id} open={openBox === id} changed={changed.has(id)} />
            {ids
              .filter((below) => BOXES[below].below === id)
              .map((below) => (
                <div key={below} className="ml-6 space-y-1">
                  <p className="text-xs text-muted-foreground">
                    In the background
                  </p>
                  <BoxCard
                    id={below}
                    open={openBox === below}
                    changed={changed.has(below)}
                  />
                </div>
              ))}
          </li>
        ))}
      </ol>
    </div>
  );
}

/**
 * The open box's panel beside the page, with its change lines; opened from
 * a session report, also the changes since the day that session started.
 */
export function OpenBox({
  id,
  calls,
  changes,
  sessionDay,
}: {
  id: BoxId;
  calls: CallDescription[];
  changes: readonly BoxChange[];
  sessionDay?: string;
}) {
  return (
    <BoxSheet title={BOXES[id].title} mark={<Mark by={BOXES[id].by} />}>
      <BoxPanel
        id={id}
        calls={calls}
        changes={recentChanges(changes.filter((change) => change.box === id))}
        since={sessionDay ? changesSince(changes, id, sessionDay) : []}
      />
    </BoxSheet>
  );
}

/**
 * A session report's link to the panel of a step, on its phase or call;
 * it says when the step changed since the day the session started.
 */
export function HowThisWorks({
  box,
  sessionDay,
  changes,
}: {
  /** The step; none for a phase or call of no step. */
  box: BoxId | null;
  sessionDay: string;
  changes: readonly BoxChange[];
}) {
  if (box === null) return null;
  const changed = changesSince(changes, box, sessionDay).length > 0;
  return (
    <Link
      href={`?box=${box}`}
      scroll={false}
      className="text-xs text-muted-foreground hover:underline"
    >
      How this works
      {changed && (
        <span className="text-amber-800 dark:text-amber-300">
          {" "}
          · changed since
        </span>
      )}
    </Link>
  );
}

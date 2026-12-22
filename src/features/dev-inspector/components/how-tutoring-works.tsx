import Link from "next/link";
import { BoxSheet } from "@/features/dev-inspector/components/box-sheet";
import { Fold } from "@/features/dev-inspector/components/fold";
import { ORIGINS } from "@/features/dev-inspector/components/origins";
import { blueprintLink } from "@/features/dev-inspector/domain/blueprint-links";
import { BOXES } from "@/features/dev-inspector/domain/tutoring-boxes";
import {
  sessionNames,
  type Box,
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
function BoxPanel({ id, calls }: { id: BoxId; calls: CallDescription[] }) {
  const box = BOXES[id];
  return (
    <div className="space-y-3">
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

function BoxCard({ id, open }: { id: BoxId; open: boolean }) {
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
      </span>
      <span className="mt-1 block text-sm text-muted-foreground">
        {box.line}
      </span>
    </Link>
  );
}

/**
 * The Student's path through a session as boxes, top to bottom, with the
 * work in the background below the step it prepares.
 */
export function SessionView({ openBox }: { openBox: BoxId | null }) {
  const ids = Object.keys(BOXES) as BoxId[];
  const steps = ids.filter((id) => !BOXES[id].below);
  return (
    <div className="max-w-xl space-y-6">
      <ol aria-label="A session" className="space-y-2">
        {steps.map((id) => (
          <li key={id} className="space-y-2">
            <BoxCard id={id} open={openBox === id} />
            {ids
              .filter((below) => BOXES[below].below === id)
              .map((below) => (
                <div key={below} className="ml-6 space-y-1">
                  <p className="text-xs text-muted-foreground">
                    In the background
                  </p>
                  <BoxCard id={below} open={openBox === below} />
                </div>
              ))}
          </li>
        ))}
      </ol>
    </div>
  );
}

/** The open box's panel beside the page. */
export function OpenBox({
  id,
  calls,
}: {
  id: BoxId;
  calls: CallDescription[];
}) {
  return (
    <BoxSheet title={BOXES[id].title} mark={<Mark by={BOXES[id].by} />}>
      <BoxPanel id={id} calls={calls} />
    </BoxSheet>
  );
}

/** A session report's link to the panel of a step, on its phase or call. */
export function HowThisWorks({
  box,
}: {
  /** The step; none for a phase or call of no step. */
  box: BoxId | null;
}) {
  if (box === null) return null;
  return (
    <Link
      href={`?box=${box}`}
      scroll={false}
      className="text-xs text-muted-foreground hover:underline"
    >
      How this works
    </Link>
  );
}

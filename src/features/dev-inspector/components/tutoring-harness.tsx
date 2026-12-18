import Link from "next/link";
import { Fold } from "@/features/dev-inspector/components/fold";
import { CallPanel } from "@/features/dev-inspector/components/how-tutoring-works";
import {
  CALCULATED,
  LEAVES,
  READ_ONLY,
  TABLES,
} from "@/features/dev-inspector/domain/tutoring-data";
import {
  CALL_ROUTES,
  HARNESS_PARTS,
  ROUTE,
} from "@/features/dev-inspector/domain/tutoring-harness";
import {
  recentChanges,
  type BoxChange,
  type CallDescription,
  type HarnessPart,
} from "@/features/dev-inspector/domain/tutoring-system";
import { cn } from "@/lib/utils";

function Changed({
  part,
  changed,
}: {
  part: HarnessPart;
  changed: Set<string>;
}) {
  if (!changed.has(part)) return null;
  return (
    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-normal text-amber-900 dark:bg-amber-950 dark:text-amber-200">
      Changed
    </span>
  );
}

function Row({ label, children }: { label: string; children: string }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd>{children}</dd>
    </>
  );
}

function Plain({ items }: { items: string[] }) {
  return (
    <ul className="list-disc space-y-1 pl-5 text-sm">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
}

/** One call: who starts it, what it gets and can't see, and what follows. */
function CallRow({ call }: { call: CallDescription }) {
  const route = CALL_ROUTES[call.name];
  return (
    <li className="rounded-md border p-3">
      <p className="flex flex-wrap items-center gap-2">
        <code className="text-sm font-medium">{call.name}</code>
        {route.box && (
          <Link
            href={`?view=harness&box=${route.box}`}
            scroll={false}
            className="text-xs underline"
          >
            Prompt and answer form
          </Link>
        )}
      </p>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        <Row label="Started by">{route.startedBy}</Row>
        <Row label="Gets">{route.gets}</Row>
        <Row label="Can't see">{route.cantSee}</Row>
        <Row label="Tools">
          {call.tools.length > 0 ? call.tools.join(", ") : "None"}
        </Row>
        <Row label="Returns">{route.returns}</Row>
        <Row label="Then code">{route.then}</Row>
      </dl>
      {!route.box && (
        <div className="mt-2">
          <CallPanel call={call} />
        </div>
      )}
    </li>
  );
}

/**
 * The harness around every model call: the route each takes, one row per
 * call, and the data tutoring stores, calculates and sends out.
 */
export function HarnessView({
  calls,
  changes,
}: {
  calls: CallDescription[];
  changes: readonly BoxChange[];
}) {
  const changed = new Set(recentChanges(changes).map((change) => change.box));
  return (
    <div className="max-w-xl space-y-8">
      <section aria-label={HARNESS_PARTS.route.title} className="space-y-2">
        <h2 className="flex items-center gap-2 font-medium">
          {HARNESS_PARTS.route.title} <Changed part="route" changed={changed} />
        </h2>
        <ol className="space-y-2">
          {ROUTE.map((stage, i) => (
            <li key={stage.title} className="rounded-md border p-3 text-sm">
              <span className="font-medium">
                {i + 1}. {stage.title}
              </span>
              <span className="mt-1 block text-muted-foreground">
                {stage.line}
              </span>
            </li>
          ))}
        </ol>
      </section>

      <section aria-label="Calls" className="space-y-2">
        <h2 className="flex items-center gap-2 font-medium">
          Calls <Changed part="brief" changed={changed} />
        </h2>
        <ul className="space-y-2">
          {calls.map((call) => (
            <CallRow key={call.name} call={call} />
          ))}
        </ul>
      </section>

      <section aria-label="Data" className="space-y-3">
        <h2 className="font-medium">Data</h2>
        <div className="space-y-1">
          {Object.entries(TABLES).map(([name, table]) => (
            <Fold
              key={name}
              summary={
                <span className="text-sm">
                  <code>{name}</code>{" "}
                  <span className="text-muted-foreground">{table.holds}</span>
                </span>
              }
              className="rounded-md border p-2"
            >
              <div className="mt-2 space-y-2 text-sm">
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
                  {Object.entries(table.columns).map(([column, text]) => (
                    <Row key={column} label={column}>
                      {text as string}
                    </Row>
                  ))}
                </dl>
                <p className="font-medium">Written by</p>
                <Plain items={table.writes} />
                <p className="font-medium">Read by</p>
                <Plain items={table.reads} />
              </div>
            </Fold>
          ))}
        </div>
        <h3 className="text-sm font-medium">
          Read from the map and the Materials
        </h3>
        <Plain items={READ_ONLY} />
        <h3 className="text-sm font-medium">Only calculated, never stored</h3>
        <Plain items={CALCULATED} />
        <h3 className="text-sm font-medium">What leaves the app</h3>
        <Plain items={LEAVES} />
      </section>
    </div>
  );
}

/** Switches between the Session and the Harness view. */
export function TutoringViews({ view }: { view: "session" | "harness" }) {
  const views = [
    { id: "session", label: "Session", href: "?view=session" },
    { id: "harness", label: "Harness", href: "?view=harness" },
  ] as const;
  return (
    <nav aria-label="Views" className="mb-4 flex gap-1">
      {views.map(({ id, label, href }) => (
        <Link
          key={id}
          href={href}
          aria-current={view === id ? "page" : undefined}
          className={cn(
            "rounded-md border px-3 py-1 text-sm hover:bg-muted",
            view === id && "border-foreground bg-muted",
          )}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}

import { Fold } from "@/features/dev-inspector/components/fold";
import { ORIGINS } from "@/features/dev-inspector/components/origins";
import type {
  Box,
  CallDescription,
} from "@/features/dev-inspector/domain/tutoring-system";

const pre =
  "mt-1 max-h-96 overflow-auto rounded bg-muted p-2 text-xs whitespace-pre-wrap";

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

function CallPanel({ call }: { call: CallDescription }) {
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
export function TutoringBox({
  box,
  calls,
}: {
  box: Box;
  calls: CallDescription[];
}) {
  return (
    <section className="space-y-2 rounded-md border p-3">
      <h2 className="font-medium">
        {box.title}{" "}
        <span className="text-xs text-muted-foreground">
          {box.by === "ai" ? "AI" : "Code"}
        </span>
      </h2>
      <p className="text-sm">{box.line}</p>
      {box.plain.map((sentence) => (
        <p key={sentence} className="text-sm text-muted-foreground">
          {sentence}
        </p>
      ))}
      <List title="Rules" items={box.rules} />
      <List title="When it fails" items={box.failures} />
      <List title="Stored" items={box.stored} />
      <List title="Differences from the blueprint" items={box.differences} />
      <div className="space-y-1">
        {calls.map((call) => (
          <CallPanel key={call.name} call={call} />
        ))}
      </div>
    </section>
  );
}

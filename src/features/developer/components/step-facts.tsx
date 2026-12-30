import type { StepText } from "@/lib/run-story";

/** What a step or call gets, gives and leads to, for a first-time reader. */
export function StepFacts({ gets, gives, then }: StepText) {
  return (
    <dl className="grid gap-x-6 gap-y-3 text-sm md:grid-cols-3">
      {[
        ["What goes in", gets],
        ["What comes out", gives],
        ["What happens with it", then],
      ].map(([name, text]) => (
        <div key={name} className="flex flex-col gap-0.5">
          <dt className="text-xs font-medium text-muted-foreground">{name}</dt>
          <dd>{text}</dd>
        </div>
      ))}
    </dl>
  );
}

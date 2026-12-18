import type { CostShare } from "@/features/dev-inspector/domain/call-reading";
import { cn } from "@/lib/utils";

/** The name and colours of each part of a call: where it comes from. */
export const ORIGINS: Record<
  CostShare["of"],
  { label: string; says: string; bar: string; box: string }
> = {
  instructions: {
    label: "System prompt",
    says: "fixed text, the same in every call of this kind",
    bar: "bg-violet-500",
    box: "border-violet-500 bg-violet-50 dark:bg-violet-950/40",
  },
  code: {
    label: "Set by the app",
    says: "written by code for this call",
    bar: "bg-stone-400",
    box: "border-stone-400 bg-stone-50 dark:bg-stone-900/60",
  },
  materials: {
    label: "Materials",
    says: "from the Student's uploaded Materials",
    bar: "bg-amber-500",
    box: "border-amber-500 bg-amber-50 dark:bg-amber-950/40",
  },
  map: {
    label: "Knowledge map",
    says: "KCs and Prerequisites of the Course",
    bar: "bg-cyan-400",
    box: "border-cyan-400 bg-cyan-50 dark:bg-cyan-950/40",
  },
  ai: {
    label: "Earlier AI text",
    says: "written by an earlier model call",
    bar: "bg-pink-400",
    box: "border-pink-400 bg-pink-50 dark:bg-pink-950/40",
  },
  student: {
    label: "Student",
    says: "what the Student wrote, chose, drew or is known for",
    bar: "bg-blue-500",
    box: "border-blue-500 bg-blue-50 dark:bg-blue-950/40",
  },
  other: {
    label: "Message",
    says: "not labelled",
    bar: "bg-stone-500",
    box: "border-stone-500 bg-stone-50 dark:bg-stone-900/60",
  },
  answer: {
    label: "Answer",
    says: "what the model answered",
    bar: "bg-green-500",
    box: "border-green-500 bg-green-50 dark:bg-green-950/40",
  },
  reasoning: {
    label: "Reasoning",
    says: "thinking before the answer, billed as output",
    bar: "bg-teal-700",
    box: "border-teal-700 bg-teal-50 dark:bg-teal-950/40",
  },
};

export const count = (n: number) => Math.round(n).toLocaleString("en");

/** US dollars as cents, with about three digits: 2.44¢, 0.132¢. */
export const cents = (dollars: number) => {
  const c = dollars * 100;
  return `${c.toFixed(c >= 10 ? 1 : c >= 1 ? 2 : 3)}¢`;
};

const percent = (part: number, whole: number) =>
  whole > 0 ? `${Math.round((100 * part) / whole)}%` : "–";

/** What a call or phase costs, by where the tokens come from. */
export function CostBar({
  shares,
  full,
  className,
}: {
  shares: readonly CostShare[];
  /** The cost a full bar stands for; the shares' own sum by default. */
  full?: number;
  className?: string;
}) {
  const total = full ?? shares.reduce((sum, s) => sum + s.cost, 0);
  if (total <= 0) return null;
  return (
    <span
      className={cn(
        "flex h-2.5 w-full overflow-hidden rounded-sm bg-muted",
        className,
      )}
    >
      {shares.map((s) => (
        <span
          key={s.of}
          className={ORIGINS[s.of].bar}
          style={{ width: `${(100 * s.cost) / total}%` }}
          title={`${ORIGINS[s.of].label}: ≈${cents(s.cost)}, ≈${count(s.tokens)} tokens`}
        />
      ))}
    </span>
  );
}

/** The colours with their names, and what each costs when shares are given. */
export function Legend({ shares }: { shares: readonly CostShare[] }) {
  const total = shares.reduce((sum, s) => sum + s.cost, 0);
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
      {shares.map((s) => (
        <li key={s.of} title={ORIGINS[s.of].says}>
          <span
            className={cn(
              "mr-1.5 inline-block size-2.5 rounded-xs",
              ORIGINS[s.of].bar,
            )}
          />
          {ORIGINS[s.of].label}{" "}
          {total > 0 && (
            <span className="text-muted-foreground">
              ≈{cents(s.cost)} · {percent(s.cost, total)}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

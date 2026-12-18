import { cn } from "@/lib/utils";

const GOOD =
  "bg-green-100 text-green-900 dark:bg-green-950 dark:text-green-200";
const HALF =
  "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200";
const BAD = "bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200";
const GREY = "bg-muted text-muted-foreground";

/** The judgements and verdicts that models and code give, with their colours. */
export const VERDICTS: Record<string, { label: string; className: string }> = {
  right: { label: "Right", className: GOOD },
  slip: { label: "Right, with a slip", className: HALF },
  small: { label: "Small flaw", className: HALF },
  with_help: { label: "With help", className: HALF },
  wrong: { label: "Wrong", className: BAD },
  missing: { label: "Missing", className: BAD },
  open: { label: "Open", className: GREY },
  untestable: { label: "Untestable", className: GREY },
};

export function Verdict({ value }: { value: string }) {
  const verdict = VERDICTS[value] ?? { label: value, className: GREY };
  return (
    <span
      className={cn(
        "inline-block rounded px-1.5 py-0.5 text-xs font-medium whitespace-nowrap",
        verdict.className,
      )}
    >
      {verdict.label}
    </span>
  );
}

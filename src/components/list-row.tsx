import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * One row of a list: its name, and what is said about it. On a phone the
 * name takes the full width with the rest below; from `sm` up the rest
 * stands on the right.
 */
export function ListRow({
  title,
  meta,
  dashed = false,
  className,
}: {
  title: ReactNode;
  /** Such as a level and a reason. */
  meta?: ReactNode;
  /** For a row that is out of the list's count, such as one left out. */
  dashed?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col gap-1 rounded-lg border px-3 py-2 text-sm sm:flex-row sm:items-baseline sm:justify-between sm:gap-4",
        dashed && "border-dashed",
        className,
      )}
    >
      <span className="min-w-0 font-medium break-words">{title}</span>
      {meta && (
        <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-muted-foreground sm:max-w-[55%] sm:shrink-0 sm:flex-nowrap sm:justify-end sm:text-right">
          {meta}
        </span>
      )}
    </div>
  );
}

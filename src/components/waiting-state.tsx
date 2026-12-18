import { Loader2Icon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * What a page shows while something it needs is being made: a spinner, what
 * is being made, and optionally its steps or that the Student can leave.
 */
export function WaitingState({
  title,
  description,
  children,
  heading: Heading = "h2",
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  /** Below the description, such as the steps of the work. */
  children?: ReactNode;
  /** `h1` when it is the whole page. */
  heading?: "h1" | "h2";
  className?: string;
}) {
  return (
    <div
      role="status"
      className={cn(
        "flex flex-col gap-3 rounded-xl border bg-card px-5 py-6",
        className,
      )}
    >
      <div className="flex items-center gap-3">
        <Loader2Icon
          aria-hidden
          className="size-5 shrink-0 animate-spin text-muted-foreground"
        />
        <Heading className="font-medium">{title}</Heading>
      </div>
      {children}
      {description && (
        <p className="text-sm text-muted-foreground">{description}</p>
      )}
    </div>
  );
}

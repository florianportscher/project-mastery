import { EyeOffIcon } from "lucide-react";
import type { ReactNode } from "react";

/**
 * Hides what a developer who studies the same Course should not see by
 * accident, such as a solution, until they click it.
 */
export function Covered({
  what,
  children,
}: {
  /** What is under the cover, such as "Solution". */
  what: string;
  children: ReactNode;
}) {
  return (
    <details className="group min-w-0 rounded-lg border border-dashed">
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-muted/50 [&::-webkit-details-marker]:hidden">
        <EyeOffIcon aria-hidden className="size-4 shrink-0" />
        <span>
          {what} is covered.{" "}
          <span className="font-medium underline underline-offset-4">
            <span className="group-open:hidden">Show</span>
            <span className="hidden group-open:inline">Hide</span>
          </span>
        </span>
      </summary>
      <div className="min-w-0 border-t border-dashed p-3">{children}</div>
    </details>
  );
}

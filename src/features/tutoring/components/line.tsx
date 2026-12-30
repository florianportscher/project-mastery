import { Markdown } from "@/components/markdown";
import { cn } from "@/lib/utils";

/** One line of the map with its formulas; "1. Mean" is no list. */
export function Line({
  children,
  className,
}: {
  children: string;
  className?: string;
}) {
  return (
    <Markdown className={cn("h-auto break-words", className)}>
      {children.replace(/^(\d+)([.)])(?=\s)/, "$1\\$2")}
    </Markdown>
  );
}

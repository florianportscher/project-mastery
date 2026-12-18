import { cn } from "@/lib/utils";

/**
 * How far the Student is with an idea, as the plan words it ("New",
 * "Alone, back in 3 days"). The same look wherever a level shows.
 */
export function Level({
  children,
  className,
}: {
  children: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "shrink-0 font-medium whitespace-nowrap text-foreground",
        className,
      )}
    >
      {children}
    </span>
  );
}

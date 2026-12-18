"use client";

import { ChevronDownIcon } from "lucide-react";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";

/** What has no chapter yet, as one line that unfolds into the list. */
export function MissingChapters({ missing }: { missing: string[] }) {
  return (
    <Collapsible className="rounded-lg border px-3 py-2 text-sm">
      <CollapsibleTrigger className="group flex w-full items-center justify-between gap-2 text-left text-muted-foreground">
        {missing.length === 1
          ? "1 idea has no chapter yet"
          : `${missing.length} ideas have no chapter yet`}
        <ChevronDownIcon
          aria-hidden
          className="size-4 shrink-0 transition-transform group-data-[state=open]:rotate-180"
        />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ul className="mt-2 flex list-disc flex-col gap-1 pl-5">
          {missing.map((name) => (
            <li key={name}>{name}</li>
          ))}
        </ul>
      </CollapsibleContent>
    </Collapsible>
  );
}

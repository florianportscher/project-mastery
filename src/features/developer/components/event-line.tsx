import type { ReactNode } from "react";
import { LocalTime } from "@/components/local-time";
import { eventDetails, title } from "@/features/developer/domain/event-text";
import type { EventRecord } from "@/features/developer/types";

/** One event: when, what, and its details. */
export function EventLine({
  event,
  about,
}: {
  event: EventRecord;
  /** What it is about, after its name, such as a link to its run. */
  about?: ReactNode;
}) {
  const details = eventDetails(event);
  return (
    <div className="flex flex-col gap-x-4 gap-y-0.5 px-4 py-2.5 text-sm sm:flex-row">
      <span className="w-36 shrink-0 text-muted-foreground">
        <LocalTime at={event.at} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span>
          <span className="font-medium">{title(event.type)}</span>
          {about && <> · {about}</>}
        </span>
        {details && (
          <span className="break-words text-muted-foreground">{details}</span>
        )}
      </div>
    </div>
  );
}

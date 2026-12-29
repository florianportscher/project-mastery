"use client";

import { useSyncExternalStore } from "react";

const subscribeToNothing = () => () => {};

const FORMAT: Intl.DateTimeFormatOptions = {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
};

/**
 * A moment to the second, in the reader's time zone. The server does not know
 * it and renders UTC, which the browser replaces after hydration.
 */
export function LocalTime({ at }: { at: string }) {
  const text = useSyncExternalStore(
    subscribeToNothing,
    () => new Date(at).toLocaleString("en", FORMAT),
    () => new Date(at).toLocaleString("en", { ...FORMAT, timeZone: "UTC" }),
  );
  return (
    <time dateTime={at} className="whitespace-nowrap tabular-nums">
      {text}
    </time>
  );
}

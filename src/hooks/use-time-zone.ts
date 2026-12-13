import { useSyncExternalStore } from "react";
import { validTimeZone } from "@/lib/time-zone";

const subscribe = () => () => {};

/**
 * The browser's time zone, for rendering dates the server counted in
 * `serverZone` (the cookie's, UTC before the first report): it renders with
 * that zone first and switches to the browser's after hydration.
 */
export function useTimeZone(serverZone: string): string {
  return useSyncExternalStore(
    subscribe,
    () => validTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone),
    () => serverZone,
  );
}

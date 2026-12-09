"use client";

import { useEffect } from "react";
import { TIME_ZONE_COOKIE, validTimeZone } from "@/lib/time-zone";

/**
 * Reports the browser's time zone to the server in the `tz` cookie, on load
 * and whenever it changes, so server code counts days in the Student's zone.
 */
export function TimeZoneCookie() {
  useEffect(() => {
    const zone = validTimeZone(
      Intl.DateTimeFormat().resolvedOptions().timeZone,
    );
    const current = document.cookie
      .split("; ")
      .find((c) => c.startsWith(`${TIME_ZONE_COOKIE}=`))
      ?.split("=")[1];
    if (current === encodeURIComponent(zone)) return;
    document.cookie = `${TIME_ZONE_COOKIE}=${encodeURIComponent(zone)}; path=/; max-age=31536000; samesite=lax`;
  }, []);
  return null;
}

import "server-only";
import { cookies } from "next/headers";
import { TIME_ZONE_COOKIE, validTimeZone } from "@/lib/time-zone";

/**
 * The Student's time zone from the `tz` cookie their browser sets; UTC
 * before it has reported one or when the name is not a time zone.
 */
export async function getTimeZone(): Promise<string> {
  return validTimeZone((await cookies()).get(TIME_ZONE_COOKIE)?.value);
}

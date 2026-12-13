import { vi } from "vitest";

// The time zone cookie only exists inside a request: tests count in UTC.
vi.mock("@/lib/time-zone-server", () => ({ getTimeZone: async () => "UTC" }));

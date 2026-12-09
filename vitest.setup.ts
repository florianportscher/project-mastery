import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

// The time zone cookie only exists inside a request: tests count in UTC.
vi.mock("@/lib/time-zone-server", () => ({ getTimeZone: async () => "UTC" }));

afterEach(() => {
  cleanup();
});

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";

vi.mock("@/features/courses", () => ({
  MaterialPicture: () => null,
  useSourcePane: () => null,
}));
vi.mock("@/components/markdown", () => ({ Markdown: () => null }));
vi.mock("@/features/chapters/server/queries", () => ({}));

afterEach(cleanup);

beforeAll(() => {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

test("a click, which is all a tap fires, opens the added mark's explanation", async () => {
  render(
    <TooltipProvider>
      <AddedMark>+</AddedMark>
    </TooltipProvider>,
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Not from your Materials" }),
  );
  expect(
    (await screen.findAllByText(/added to explain the idea/)).length,
  ).toBeGreaterThan(0);
});

const { AddedMark } = await import("./chapter-text");

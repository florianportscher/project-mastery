import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import type { GraphPage } from "@/features/chapters/server/graph";

const save = vi.fn();
vi.mock("@/features/chapters/server/actions", () => ({
  saveGraphChanges: (input: unknown) => save(input),
  compareGraphChanges: vi.fn(),
}));
vi.mock("@/features/chapters/hooks/use-wide-screen", () => ({
  useWideScreen: () => true,
}));

afterEach(() => {
  cleanup();
  save.mockReset();
});

beforeAll(() => {
  // What the Select needs of a browser.
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.scrollIntoView = () => {};
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

const { GraphEditor } = await import("./graph-editor");

const page: GraphPage = {
  boxes: [],
  groups: [
    {
      id: "g1",
      name: "Tests",
      x: 0,
      y: 0,
      width: 400,
      height: 260,
      compared: false,
    },
  ],
  arrows: [],
  loose: ["a", "b"],
  wrong: [],
  missing: [],
  version: 0,
  names: { a: "Null hypothesis", b: "p-value" },
  canCompare: false,
};

/** Opens a Select by its label and picks an option, by keyboard. */
function choose(label: string, option: string) {
  fireEvent.keyDown(screen.getByLabelText(label), { key: "Enter" });
  fireEvent.keyDown(screen.getByRole("option", { name: option }), {
    key: "Enter",
  });
}

test("a loose box joins a group, an arrow gets its text and is deleted, all saved", async () => {
  save.mockImplementation(({ version }: { version: number }) =>
    Promise.resolve({
      ok: true,
      data: {
        saved: true,
        version: version + 1,
        compare: { canCompare: true, wrong: [], missing: [] },
      },
    }),
  );
  render(<GraphEditor courseId="c1" page={page} />);

  choose("Add Null hypothesis to a group", "Tests");
  fireEvent.click(
    screen.getByRole("button", { name: "Add p-value to the graph" }),
  );
  choose("Draw an arrow to", "Null hypothesis");
  fireEvent.change(screen.getByLabelText("What does this arrow mean?"), {
    target: { value: "is rejected by" },
  });

  await waitFor(
    () => {
      const edit = save.mock.calls.at(-1)?.[0].edit;
      expect(edit.arrows).toEqual([
        expect.objectContaining({ from: "b", to: "a", text: "is rejected by" }),
      ]);
      expect(edit.boxes).toContainEqual(
        expect.objectContaining({ kcId: "a", groupId: "g1" }),
      );
    },
    { timeout: 4000 },
  );

  fireEvent.click(screen.getByRole("button", { name: "Delete the arrow" }));
  await waitFor(
    () => expect(save.mock.calls.at(-1)?.[0].edit.arrows).toEqual([]),
    { timeout: 4000 },
  );
  expect(screen.getByRole("button", { name: "Compare" })).toBeEnabled();
});

import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";

const COURSE = "aaaaaaaa-c000-4000-8000-000000000001";
const MATERIAL = "aaaaaaaa-0000-4000-8000-0000000000a1";

const openSource = vi.fn();
vi.mock("@/features/courses/server/actions", () => ({
  openSource: (...args: unknown[]) => openSource(...args),
}));
// The file itself loads from Storage; the pane only says what to show.
vi.mock("@/features/courses/components/material-file", () => ({
  MaterialFile: ({
    name,
    page,
    marked,
    defaultZoom,
    onPageChange,
    onZoomChange,
  }: {
    name: string;
    page?: number;
    marked?: { from: number; to: number };
    defaultZoom?: number;
    onPageChange?: (page: number) => void;
    onZoomChange?: (zoom: number) => void;
  }) => (
    <>
      <p>
        File {name} at page {page}
      </p>
      <p>Zoom {defaultZoom}</p>
      <button
        onClick={() => {
          onPageChange?.(7);
          onZoomChange?.(1.5);
        }}
      >
        Read on
      </button>
      {marked && (
        <p>
          Marked {marked.from}-{marked.to}
        </p>
      )}
    </>
  ),
}));
// Wide: the pane sits beside the page.
window.matchMedia = (query: string) =>
  ({
    matches: true,
    media: query,
    addEventListener() {},
    removeEventListener() {},
  }) as unknown as MediaQueryList;

const { WithSourcePane } = await import("./source-pane");
const { useSourcePane } =
  await import("@/features/courses/hooks/use-source-pane");

function Opener({
  pageFrom = 3,
  pageTo = 5,
}: {
  pageFrom?: number;
  pageTo?: number;
}) {
  const pane = useSourcePane();
  return (
    <button
      onClick={() =>
        pane?.openSource({ materialId: MATERIAL, pageFrom, pageTo })
      }
    >
      Open source
    </button>
  );
}

const Harness = (props: { pageFrom?: number; pageTo?: number }) => (
  <WithSourcePane courseId={COURSE}>
    <Opener {...props} />
  </WithSourcePane>
);

beforeEach(() => {
  openSource.mockReset();
  openSource.mockResolvedValue({
    ok: true,
    data: {
      materialId: MATERIAL,
      materialName: "Lecture 7",
      pageFrom: 3,
      pageTo: 5,
    },
  });
});

test("opening a source shows the pages in the pane, and Close closes it", async () => {
  render(<Harness />);

  fireEvent.click(screen.getByRole("button", { name: "Open source" }));

  const pane = screen.getByRole("complementary", { name: "Source" });
  expect(
    await within(pane).findByText("File Lecture 7 at page 3"),
  ).toBeVisible();
  expect(pane).toHaveTextContent("pp. 3–5");
  expect(openSource).toHaveBeenCalledWith({
    courseId: COURSE,
    materialId: MATERIAL,
    pageFrom: 3,
    pageTo: 5,
  });
  expect(screen.getByText("Marked 3-5")).toBeVisible();

  fireEvent.click(within(pane).getByRole("button", { name: "Close source" }));
  expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
});

test("a page the Material lacks shows the note at page 1", async () => {
  openSource.mockResolvedValue({
    ok: true,
    data: {
      materialId: MATERIAL,
      materialName: "Lecture 7",
      pageFrom: 1,
      pageTo: 1,
      pageNotFound: true,
    },
  });
  render(<Harness pageFrom={99} pageTo={99} />);

  fireEvent.click(screen.getByRole("button", { name: "Open source" }));

  expect(await screen.findByText("File Lecture 7 at page 1")).toBeVisible();
  expect(screen.getByText("The cited page wasn't found.")).toBeVisible();
  expect(screen.queryByText(/^Marked/)).not.toBeInTheDocument();
});

test("a source not in the Course shows that it could not be found", async () => {
  openSource.mockResolvedValue({
    ok: false,
    message: "This source could not be found.",
  });
  render(<Harness />);

  fireEvent.click(screen.getByRole("button", { name: "Open source" }));

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "This source could not be found.",
  );
});

test("expand shows the page and zoom reached, and Esc returns to them", async () => {
  render(<Harness />);
  fireEvent.click(screen.getByRole("button", { name: "Open source" }));
  fireEvent.click(await screen.findByRole("button", { name: "Read on" }));

  fireEvent.click(screen.getByRole("button", { name: "Expand source" }));

  const full = screen.getByRole("dialog");
  expect(within(full).getByText("File Lecture 7 at page 7")).toBeVisible();
  expect(within(full).getByText("Zoom 1.5")).toBeVisible();

  fireEvent.keyDown(full, { key: "Escape" });

  const pane = await screen.findByRole("complementary", { name: "Source" });
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(within(pane).getByText("File Lecture 7 at page 7")).toBeVisible();
  expect(within(pane).getByText("Zoom 1.5")).toBeVisible();
});

test("the divider resizes with arrow keys, remembers the width, and resets on double-click", async () => {
  window.localStorage.clear();
  render(<Harness />);
  fireEvent.click(screen.getByRole("button", { name: "Open source" }));
  const divider = await screen.findByRole("separator");
  const pane = screen.getByRole("complementary", { name: "Source" });

  fireEvent.keyDown(divider, { key: "ArrowLeft" });
  expect(pane.style.width).toMatch(/vw$/);
  expect(window.localStorage.getItem("source-pane-width")).not.toBeNull();

  fireEvent.doubleClick(divider);
  expect(pane.style.width).toBe("");
  expect(window.localStorage.getItem("source-pane-width")).toBeNull();
});

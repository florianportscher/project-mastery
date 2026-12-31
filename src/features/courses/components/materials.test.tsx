import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import type { MaterialListItem } from "@/features/courses/types";
import { Materials } from "./materials";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock("@/features/courses/server/actions", () => ({
  moveMaterial: vi.fn(),
  renameMaterial: vi.fn(),
  deleteMaterial: vi.fn(),
}));
vi.mock("@/features/ingestion", () => ({
  canStartParse: () => false,
  isParseRunning: () => false,
  parseStateLabel: () => "Parsed",
  startMaterialParse: vi.fn(),
}));
const add = vi.hoisted(() => vi.fn());
vi.mock("@/features/courses/hooks/use-material-uploads", () => ({
  useMaterialUploads: () => ({
    uploads: [],
    add,
    retry: vi.fn(),
    remove: vi.fn(),
  }),
}));

const material: MaterialListItem = {
  id: "m1",
  name: "Lecture 1",
  mediaType: "application/pdf",
  sizeBytes: 123_456,
  versionsBefore: [],
  createdAt: "2026-11-01T10:00:00Z",
  parse: {
    status: "parsed",
    pagesDone: 12,
    pagesTotal: 12,
    failure: null,
    startFailed: false,
    unreadablePages: [],
  },
};

const renderMaterials = (developer: boolean) =>
  render(
    <Materials
      ownerId="u1"
      courseId="c1"
      developer={developer}
      materials={[material]}
    />,
  );

test("a Student sees type, pages and date, with no size, Parsed or chunks link", () => {
  renderMaterials(false);
  const entry = screen.getByRole("listitem");
  expect(entry).toHaveTextContent("PDF · 12 pages ·");
  expect(entry).not.toHaveTextContent(/KB|MB/);
  expect(entry).not.toHaveTextContent("Parsed");
  expect(screen.queryByRole("link")).toBeNull();
});

test("a developer gets the links to the chunks and to the parse's record", () => {
  renderMaterials(true);
  expect(screen.getByRole("link", { name: "View chunks" })).toHaveAttribute(
    "href",
    "/courses/c1/materials/m1",
  );
  expect(screen.getByRole("link", { name: "What happened" })).toHaveAttribute(
    "href",
    "/developer/runs/m1",
  );
});

test("a file with a known name is asked about, the others are uploaded", () => {
  const { container } = renderMaterials(false);
  const input = container.querySelector('input[type="file"]')!;
  const [again, fresh] = ["Lecture 1.pdf", "Lecture 2.pdf"].map(
    (name) => new File(["%PDF"], name, { type: "application/pdf" }),
  );
  const pick = () => {
    add.mockClear();
    fireEvent.change(input, { target: { files: [again, fresh] } });
    expect(add).toHaveBeenCalledExactlyOnceWith([{ file: fresh }]);
    expect(
      screen.getByRole("dialog", { name: "New version of this file?" }),
    ).toHaveTextContent("Lecture 1");
  };
  const answer = (name: string) =>
    fireEvent.click(screen.getByRole("button", { name }));

  pick();
  answer("Replace the old one");
  expect(add).toHaveBeenLastCalledWith([{ file: again, replaces: material }]);
  expect(screen.queryByRole("dialog")).toBeNull();

  pick();
  answer("Keep both");
  expect(add).toHaveBeenLastCalledWith([{ file: again }]);

  // Closing it uploads nothing more.
  pick();
  answer("Close");
  expect(add).toHaveBeenCalledOnce();
  expect(screen.queryByRole("dialog")).toBeNull();
});

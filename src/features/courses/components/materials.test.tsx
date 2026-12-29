import { render, screen } from "@testing-library/react";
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
vi.mock("@/features/courses/hooks/use-material-uploads", () => ({
  useMaterialUploads: () => ({
    uploads: [],
    add: vi.fn(),
    retry: vi.fn(),
    remove: vi.fn(),
  }),
}));

const material: MaterialListItem = {
  id: "m1",
  name: "Lecture 1",
  mediaType: "application/pdf",
  sizeBytes: 123_456,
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

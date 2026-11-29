import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import type { KnowledgeMapView } from "@/features/knowledge-map/types";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh() {} }) }));
vi.mock("@/features/knowledge-map/server/actions", () => ({
  startKnowledgeMapBuild: vi.fn(),
}));

afterEach(() => {
  cleanup();
});

const { MapBuildState } = await import("./map-build-controls");

const map: KnowledgeMapView = {
  courseId: "c1",
  build: {
    status: "built",
    failureReason: null,
    finishedAt: "2026-10-20T10:00:00Z",
    startedAt: "2026-10-20T09:50:00Z",
    progress: { stage: "finishing" },
  },
  kcs: [],
  prerequisites: [],
  checkReport: null,
  canBuild: true,
  needsUpdate: false,
} as unknown as KnowledgeMapView;

const weak = {
  ...map,
  checkReport: {
    uncitedPages: [{ material: "Notes", pages: [1, 2] }],
    exercisesWithoutKcs: [],
    duplicates: [],
    unitsBelowCoverage: [{ unit: "Notes p. 3–9", coverage: 0.3 }],
    unreadPages: [{ material: "Notes", pages: [10, 36, 37, 38] }],
    unitsNotExtracted: [],
    exercisesNotGrouped: false,
  },
};

describe("the map's state on the Materials tab", () => {
  test("says when the map was built and offers Update map", () => {
    render(<MapBuildState map={map} />);
    const status = screen.getByRole("status", { name: "Build status" });
    expect(status).toHaveTextContent(/Map built .*2026/);
    expect(
      within(status).getByRole("button", { name: "Update map" }),
    ).toBeEnabled();
  });

  test("shows the update's stage while it runs", () => {
    render(
      <MapBuildState
        map={{
          ...map,
          build: {
            ...map.build!,
            status: "building",
            progress: { stage: "materials", done: 3, total: 4 },
          },
        }}
      />,
    );
    expect(
      screen.getByRole("progressbar", { name: "Update progress" }),
    ).toBeVisible();
    expect(screen.queryByRole("button", { name: "Update map" })).toBeNull();
  });

  test("shows a failed update's reason with Try again", () => {
    render(
      <MapBuildState
        map={{
          ...map,
          build: {
            ...map.build!,
            status: "failed",
            failureReason: "The AI stopped answering.",
          },
        }}
      />,
    );
    expect(screen.getByText(/The AI stopped answering\./)).toBeVisible();
    expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
  });

  test("tells in one line what the AI missed, with the full lists outside production", () => {
    render(<MapBuildState map={weak} />);
    const note = screen.getByRole("note", { name: "Map check" });
    expect(note).toHaveTextContent(
      "The AI couldn't read pp. 10, 36–38 and covered Notes p. 3–9 only in part.",
    );
    expect(within(note).queryByText("Check report")).toBeNull();
    cleanup();

    render(<MapBuildState map={weak} checkDetails />);
    const full = screen.getByRole("note", { name: "Map check" });
    expect(full).toHaveTextContent("Notes pp. 1–2");
    expect(full).toHaveTextContent("Notes p. 3–9: 30%");
  });

  test("says nothing of a full build", () => {
    render(
      <MapBuildState
        map={{
          ...weak,
          checkReport: {
            ...weak.checkReport,
            unitsBelowCoverage: [],
            unreadPages: [],
          },
        }}
      />,
    );
    expect(screen.queryByRole("note", { name: "Map check" })).toBeNull();
  });
});

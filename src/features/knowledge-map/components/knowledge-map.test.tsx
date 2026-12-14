import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, test, vi } from "vitest";
import type { KcView, KnowledgeMapView } from "@/features/knowledge-map/types";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh() {} }) }));
vi.mock("@/features/knowledge-map/server/actions", () => ({
  startKnowledgeMapBuild: vi.fn(),
}));
// The page lays the graph out in a web worker; here the same ELK runs
// in-process.
vi.mock("@/features/knowledge-map/hooks/use-graph-layout", async () => {
  const { useEffect, useState } = await import("react");
  const { default: ELK } = await import("elkjs/lib/elk.bundled.js");
  const elk = new ELK();
  return {
    useGraphLayout(graph: object) {
      const [laidOut, setLaidOut] = useState<object | null>(null);
      useEffect(() => {
        // ELK can finish after the test ends, when jsdom is gone. Ignore a
        // result that arrives once the component has unmounted.
        let mounted = true;
        void elk.layout(graph as never).then((result) => {
          if (mounted) setLaidOut(result);
        });
        return () => {
          mounted = false;
        };
      }, [graph]);
      return { laidOut, failed: false };
    },
  };
});

// Vitest globals are off, so Testing Library does not unmount after each test.
afterEach(() => {
  cleanup();
});

beforeAll(() => {
  // What React Flow and the panel's breakpoint read, which jsdom lacks.
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  window.matchMedia = (query: string) =>
    ({
      matches: false,
      media: query,
      addEventListener() {},
      removeEventListener() {},
    }) as unknown as MediaQueryList;
});

const { KnowledgeMap } = await import("./knowledge-map");

const kc = (id: string, name: string): KcView => ({
  id,
  name,
  description: `About ${name}.`,
  origin: "content",
  sources: [],
});

const map: KnowledgeMapView = {
  courseId: "c1",
  build: {
    status: "built",
    failureReason: null,
    finishedAt: null,
    startedAt: "2026-10-20T10:00:00Z",
    progress: null,
  },
  kcs: [kc("k1", "Momentum"), kc("k2", "Nozzles")],
  prerequisites: [{ from: "k1", to: "k2" }],
  exercises: [
    {
      id: "e1",
      name: "Ex. 7.2b",
      kcs: ["k2"],
      difficulty: 3,
      question: "Find the exit speed.",
      solution: "About 2 km/s.",
    },
  ],
  checkReport: null,
  canBuild: true,
  needsUpdate: false,
};

const renderMap = (details = true) =>
  render(<KnowledgeMap map={map} details={details} />);

test("clicking a KC node opens its panel", async () => {
  renderMap();
  fireEvent.click(await screen.findByRole("button", { name: "Nozzles" }));

  const panel = screen.getByRole("complementary", { name: "Nozzles" });
  const section = (name: string) => within(panel).getByRole("region", { name });
  expect(section("Overview")).toHaveTextContent("About Nozzles.");
  expect(section("Links")).toHaveTextContent("Momentum");

  // A Prerequisite in the panel selects that KC.
  fireEvent.click(
    within(section("Links")).getAllByRole("button", { name: "Momentum" })[0]!,
  );
  expect(section("Overview")).toHaveTextContent("About Momentum.");
  expect(section("Links")).toHaveTextContent("Nozzles");
});

test("in production the KC panel shows only what the KC is", async () => {
  renderMap(false);
  fireEvent.click(await screen.findByRole("button", { name: "Nozzles" }));

  const panel = screen.getByRole("complementary", { name: "Nozzles" });
  expect(within(panel).getByRole("region", { name: "Overview" })).toBeVisible();
  expect(within(panel).queryByRole("region", { name: "Links" })).toBeNull();
});

test("an Exercise node shows its difficulty and opens its panel", async () => {
  renderMap();
  const node = await screen.findByRole("button", { name: "Ex. 7.2b" });
  expect(node).toHaveTextContent("Hard");
  fireEvent.click(node);

  const panel = screen.getByRole("complementary", { name: "Ex. 7.2b" });
  const section = (name: string) => within(panel).getByRole("region", { name });
  expect(section("Question")).toHaveTextContent("Find the exit speed.");
  expect(section("Solution")).toHaveTextContent("Show the solution");

  // A KC it tests selects that KC.
  fireEvent.click(
    within(section("Tests")).getByRole("button", { name: "Nozzles" }),
  );
  const kcPanel = screen.getByRole("complementary", { name: "Nozzles" });
  expect(
    within(kcPanel).getByRole("region", { name: "Exercises" }),
  ).toHaveTextContent("Ex. 7.2b");
});

const faded = (name: string) =>
  within(screen.getByRole("application", { name: "Knowledge map graph" }))
    .getByRole("button", { name })
    .closest(".react-flow__node")!
    .classList.contains("opacity-30");

test("a selected node focuses its neighbours until Esc", async () => {
  renderMap();
  fireEvent.click(await screen.findByRole("button", { name: "Ex. 7.2b" }));
  expect(faded("Nozzles")).toBe(false);
  expect(faded("Momentum")).toBe(true);

  fireEvent.keyDown(document, { key: "Escape" });
  expect(screen.queryByRole("complementary")).toBeNull();
  expect(faded("Momentum")).toBe(false);
});

test("the check report has no box of its own", async () => {
  renderWith(withDuplicate);
  await screen.findByRole("button", { name: "Nozzles" });
  expect(screen.queryByText(/KCs without links/)).toBeNull();
});

test("the graph has zoom buttons and no library attribution", async () => {
  renderWith(withDuplicate);
  await screen.findByRole("button", { name: "Nozzles" });
  expect(screen.getByRole("button", { name: "Zoom in" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Zoom out" })).toBeVisible();
  expect(screen.queryByRole("link", { name: /React Flow/ })).toBeNull();
});

const withDuplicate = {
  ...map,
  checkReport: {
    uncitedPages: [],
    exercisesWithoutKcs: [],
    duplicates: [{ a: "Nozzles", b: "Jet nozzles", similarity: 0.9 }],
    unitsBelowCoverage: [],
    unreadPages: [],
    unitsNotExtracted: [],
    exercisesNotGrouped: false,
  },
};

const renderWith = (view: KnowledgeMapView) =>
  render(<KnowledgeMap map={view} />);

test("a KC node shows its check-report badges", async () => {
  renderWith(withDuplicate);
  const node = await screen.findByRole("button", { name: "Nozzles" });
  const badge = "Possible duplicate of Jet nozzles";
  expect(within(node).getByRole("img", { name: badge })).toBeVisible();
  const other = screen.getByRole("button", { name: "Momentum" });
  expect(within(other).queryByRole("img", { name: badge })).toBeNull();
});

describe("saved settings", () => {
  test("the saved layers apply", async () => {
    localStorage.setItem(
      "knowledge-map-settings",
      JSON.stringify({ layers: { exercises: false } }),
    );
    renderWith(withDuplicate);
    await screen.findByRole("button", { name: "Nozzles" });
    expect(screen.queryByRole("button", { name: "Ex. 7.2b" })).toBeNull();
    localStorage.clear();
  });

  test("an invalid saved value falls back to the defaults", async () => {
    localStorage.setItem("knowledge-map-settings", "{broken");
    renderWith(withDuplicate);
    await screen.findByRole("button", { name: "Nozzles" });
    expect(screen.getByRole("button", { name: "Ex. 7.2b" })).toBeVisible();
    localStorage.clear();
  });
});

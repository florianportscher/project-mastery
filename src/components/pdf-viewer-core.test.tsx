import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { useEffect, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { PdfViewerCore } from "./pdf-viewer-core";

const pdf = vi.hoisted(() => ({
  loadFails: false,
  // A page's `view` box by page index; a page without one is 600 x 800.
  views: [] as number[][],
}));

// PDF.js needs a worker and canvas, which jsdom lacks. The mock loads a
// five-page document of 600 x 800 pages, or fails to when `pdf.loadFails` is
// set, renders each requested page number as text, and has a link inside the
// PDF to page 4.
vi.mock("react-pdf", () => ({
  pdfjs: { GlobalWorkerOptions: {} },
  Document: ({
    children,
    error,
    onLoadSuccess,
    onItemClick,
  }: {
    children: ReactNode;
    error: ReactNode;
    onLoadSuccess: (document: unknown) => void;
    onItemClick: (item: { pageNumber: number }) => void;
  }) => {
    useEffect(() => {
      if (!pdf.loadFails) {
        onLoadSuccess({
          numPages: 5,
          getPage: async (number: number) => ({
            view: pdf.views[number - 1] ?? [0, 0, 600, 800],
          }),
        });
      }
    }, [onLoadSuccess]);
    if (pdf.loadFails) return <div>{error}</div>;
    return (
      <div>
        <button type="button" onClick={() => onItemClick({ pageNumber: 4 })}>
          Contents: chapter 4
        </button>
        {children}
      </div>
    );
  },
  // `drawn.finish(page, width)` ends that page's drawing, as PDF.js would.
  Page: ({
    pageNumber,
    width,
    onRenderSuccess,
  }: {
    pageNumber: number;
    width: number;
    onRenderSuccess: () => void;
  }) => {
    useEffect(() => {
      drawn.pending.set(`${pageNumber}@${width}`, onRenderSuccess);
    });
    return (
      <div data-testid="pdf-page" data-width={width}>
        {pageNumber}
      </div>
    );
  },
}));

const drawn = vi.hoisted(() => ({
  pending: new Map<string, () => void>(),
  finish(page: number, width: number) {
    this.pending.get(`${page}@${width}`)?.();
  },
}));

// Pages whose numbers are in `near` count as close to the viewport.
const viewport = vi.hoisted(() => ({ near: new Set<number>([1, 2, 3, 4, 5]) }));
const scrolled = vi.hoisted(() => ({ top: 0 }));

beforeEach(() => {
  pdf.loadFails = false;
  pdf.views = [];
  viewport.near = new Set([1, 2, 3, 4, 5]);
  scrolled.top = 0;
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private callback: ResizeObserverCallback) {}
      observe() {
        this.callback(
          [{ contentRect: { width: 600 } } as ResizeObserverEntry],
          this as unknown as ResizeObserver,
        );
      }
      disconnect() {}
    },
  );
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(private callback: IntersectionObserverCallback) {}
      observe(target: Element) {
        const number = Number((target as HTMLElement).dataset.page);
        this.callback(
          [
            { target, isIntersecting: viewport.near.has(number) },
          ] as IntersectionObserverEntry[],
          this as unknown as IntersectionObserver,
        );
      }
      disconnect() {}
    },
  );
  // jsdom does not scroll: record where the viewer scrolls to.
  Object.defineProperty(HTMLElement.prototype, "scrollTop", {
    configurable: true,
    get: () => scrolled.top,
    set: (value: number) => {
      scrolled.top = value;
    },
  });
});

afterEach(() => {
  Reflect.deleteProperty(HTMLElement.prototype, "scrollTop");
});

// A page is 600 x 800 at zoom 1 in a 600-wide container, plus the 8px gap.
const PAGE_STRIDE = 808;

describe("PdfViewerCore", () => {
  test("shows all pages and opens at the requested one", async () => {
    render(<PdfViewerCore file="/slides.pdf" defaultPage={3} />);

    expect(await screen.findAllByTestId("pdf-page")).toHaveLength(5);
    expect(screen.getByText("Page 3 of 5")).toBeInTheDocument();
    expect(scrolled.top).toBe(2 * PAGE_STRIDE);
  });

  test("lays out each page at its own size, also in scroll math", async () => {
    // A portrait page, a landscape one, a portrait one.
    pdf.views = [
      [0, 0, 600, 800],
      [0, 0, 800, 600],
      [0, 0, 600, 800],
    ];
    const { container } = render(
      <PdfViewerCore file="/mixed.pdf" defaultPage={3} />,
    );

    await screen.findAllByTestId("pdf-page");
    await waitFor(() =>
      expect(
        [...container.querySelectorAll<HTMLElement>("[data-page]")]
          .slice(0, 3)
          .map((box) => box.style.height),
      ).toEqual(["800px", "450px", "800px"]),
    );
    // Page 3 starts below pages 1 and 2 and their gaps.
    expect(scrolled.top).toBe(800 + 8 + 450 + 8);

    scrolled.top = 800 + 8 + 100;
    fireEvent.scroll(container.querySelector(".overflow-auto")!);
    expect(screen.getByText("Page 2 of 5")).toBeInTheDocument();
  });

  test("renders only the pages near the viewport", async () => {
    viewport.near = new Set([1, 2]);
    render(<PdfViewerCore file="/slides.pdf" />);

    const pages = await screen.findAllByTestId("pdf-page");
    expect(pages.map((element) => element.textContent)).toEqual(["1", "2"]);
  });

  test("marks the cited pages", async () => {
    const { container } = render(
      <PdfViewerCore file="/slides.pdf" marked={{ from: 2, to: 3 }} />,
    );

    await screen.findAllByTestId("pdf-page");
    const marked = [...container.querySelectorAll("[data-marked]")].map(
      (element) => (element as HTMLElement).dataset.page,
    );
    expect(marked).toEqual(["2", "3"]);
    expect(screen.getAllByText("Cited")).toHaveLength(2);
  });

  test("reports the page the Student scrolls to", async () => {
    const onPageChange = vi.fn();
    const { container } = render(
      <PdfViewerCore file="/slides.pdf" onPageChange={onPageChange} />,
    );
    await screen.findAllByTestId("pdf-page");

    scrolled.top = 2 * PAGE_STRIDE + 100;
    fireEvent.scroll(container.querySelector(".overflow-auto")!);

    expect(onPageChange).toHaveBeenLastCalledWith(3);
    expect(screen.getByText("Page 3 of 5")).toBeInTheDocument();
  });

  test("clamps a page number beyond the document", async () => {
    render(<PdfViewerCore file="/slides.pdf" defaultPage={42} />);

    expect(await screen.findByText("Page 5 of 5")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next page" })).toBeDisabled();
  });

  test("says so when the document cannot be loaded", async () => {
    pdf.loadFails = true;
    render(<PdfViewerCore file="/broken.pdf" />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The document could not be loaded.",
    );
    expect(screen.queryByRole("navigation", { name: "Pages" })).toBeNull();
  });

  test("a link inside the PDF jumps to its page", async () => {
    const onPageChange = vi.fn();
    render(<PdfViewerCore file="/slides.pdf" onPageChange={onPageChange} />);

    fireEvent.click(
      await screen.findByRole("button", { name: "Contents: chapter 4" }),
    );

    expect(screen.getByText("Page 4 of 5")).toBeInTheDocument();
    expect(onPageChange).toHaveBeenLastCalledWith(4);
    expect(scrolled.top).toBe(3 * PAGE_STRIDE);
  });

  test("navigates with the page buttons", async () => {
    render(<PdfViewerCore file="/slides.pdf" defaultPage={2} />);

    fireEvent.click(await screen.findByRole("button", { name: "Next page" }));
    expect(scrolled.top).toBe(2 * PAGE_STRIDE);

    fireEvent.click(screen.getByRole("button", { name: "Previous page" }));
    fireEvent.click(screen.getByRole("button", { name: "Previous page" }));
    expect(screen.getByText("Page 1 of 5")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Previous page" }),
    ).toBeDisabled();
  });

  test("zooms in 25% steps between 50% and 300%", async () => {
    render(<PdfViewerCore file="/slides.pdf" />);
    const zoomIn = await screen.findByRole("button", { name: "Zoom in" });
    const zoomOut = screen.getByRole("button", { name: "Zoom out" });

    fireEvent.click(zoomIn);
    expect(screen.getByText("125%")).toBeInTheDocument();
    fireEvent.click(zoomOut);
    fireEvent.click(zoomOut);
    expect(screen.getByText("75%")).toBeInTheDocument();
    fireEvent.click(zoomOut);
    fireEvent.click(zoomOut);
    expect(screen.getByText("50%")).toBeInTheDocument();
    expect(zoomOut).toBeDisabled();

    for (let step = 0; step < 10; step++) fireEvent.click(zoomIn);
    expect(screen.getByText("300%")).toBeInTheDocument();
    expect(zoomIn).toBeDisabled();
  });

  test("a pinch zooms the PDF and not the app", async () => {
    const { container } = render(<PdfViewerCore file="/slides.pdf" />);
    await screen.findAllByTestId("pdf-page");
    const scroller = container.querySelector(".overflow-auto")!;

    const pinchOut = new WheelEvent("wheel", {
      ctrlKey: true,
      deltaY: -20,
      cancelable: true,
    });
    act(() => {
      scroller.dispatchEvent(pinchOut);
    });
    expect(pinchOut.defaultPrevented).toBe(true);
    expect(screen.getByText("122%")).toBeInTheDocument();

    // A plain wheel scrolls as usual.
    const scroll = new WheelEvent("wheel", { deltaY: 20, cancelable: true });
    scroller.dispatchEvent(scroll);
    expect(scroll.defaultPrevented).toBe(false);
  });

  test("a zoomed page keeps its old drawing until the new one has drawn", async () => {
    viewport.near = new Set([1]);
    render(<PdfViewerCore file="/slides.pdf" />);
    await screen.findAllByTestId("pdf-page");
    act(() => drawn.finish(1, 600));
    vi.useFakeTimers();
    try {
      fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
      act(() => {
        vi.advanceTimersByTime(250);
      });
      const layers = screen.getAllByTestId("pdf-page");
      expect(layers.map((layer) => layer.dataset.width)).toEqual([
        "600",
        "750",
      ]);
      expect(layers[0]!.parentElement).toBeVisible();
      expect(layers[1]!.parentElement).not.toBeVisible();

      act(() => drawn.finish(1, 750));
      const [layer] = screen.getAllByTestId("pdf-page");
      expect(screen.getAllByTestId("pdf-page")).toHaveLength(1);
      expect(layer!.dataset.width).toBe("750");
      expect(layer!.parentElement).toBeVisible();
    } finally {
      vi.useRealTimers();
    }
  });

  test("a zoom keeps the point under the pinch, or the view's centre, in place", async () => {
    const { container } = render(<PdfViewerCore file="/slides.pdf" />);
    await screen.findAllByTestId("pdf-page");
    const scroller = container.querySelector<HTMLElement>(".overflow-auto")!;
    Object.defineProperty(scroller, "clientWidth", { value: 600 });
    Object.defineProperty(scroller, "clientHeight", { value: 400 });
    let left = 0;
    Object.defineProperty(scroller, "scrollLeft", {
      get: () => left,
      set: (value: number) => {
        left = value;
      },
    });
    scrolled.top = PAGE_STRIDE;

    // Pinch over the point 300 px right and 100 px down on page 2, to 122%.
    act(() => {
      scroller.dispatchEvent(
        new WheelEvent("wheel", {
          ctrlKey: true,
          deltaY: -20,
          clientX: 300,
          clientY: 100,
          cancelable: true,
        }),
      );
    });
    const pageWidth = Math.round(600 * Math.exp(0.2));
    const stride = (pageWidth * 4) / 3 + 8;
    expect(left).toBeCloseTo(pageWidth / 2 - 300);
    expect(scrolled.top).toBeCloseTo(
      ((PAGE_STRIDE + 100) / PAGE_STRIDE) * stride - 100,
    );

    // The button zooms around the centre of the view.
    const before = { left, top: scrolled.top, pageWidth, stride };
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    const afterWidth = 600 * 1.25;
    const afterStride = (afterWidth * 4) / 3 + 8;
    expect(left).toBeCloseTo(
      ((before.left + 300) / before.pageWidth) * afterWidth - 300,
    );
    expect(scrolled.top).toBeCloseTo(
      ((before.top + 200) / before.stride) * afterStride - 200,
    );
  });
});

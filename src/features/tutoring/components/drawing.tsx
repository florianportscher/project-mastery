"use client";

import { ArrowDownIcon } from "lucide-react";
import { useRef, useState, type PointerEvent } from "react";
import type { Drawing, TreeNode } from "@/features/tutoring/domain/drawing";
import { useElementWidth } from "@/hooks/use-element-width";
import { cn } from "@/lib/utils";

/** A drawing of a chapter, from the data that its writer gave. */
export function DrawingFigure({ drawing }: { drawing: Drawing }) {
  return (
    <figure className="flex flex-col gap-3 rounded-xl border bg-card p-4">
      {drawing.title && (
        <figcaption className="text-sm font-medium">{drawing.title}</figcaption>
      )}
      <Content drawing={drawing} />
    </figure>
  );
}

function Content({ drawing }: { drawing: Drawing }) {
  switch (drawing.kind) {
    case "bars":
      return <Bars {...drawing} />;
    case "curve":
      return <Curves {...drawing} />;
    case "tree":
      return <Tree nodes={drawing.roots} />;
    case "steps":
      return (
        <ol className="flex flex-col items-start gap-1 text-sm">
          {drawing.steps.map(({ label, next }, index) => (
            <li key={index} className="flex flex-col items-start gap-1">
              <span className="rounded-lg border bg-background px-3 py-1.5">
                {label}
              </span>
              {index < drawing.steps.length - 1 && (
                <span className="flex items-center gap-2 pl-3 text-muted-foreground">
                  <ArrowDownIcon className="size-4" aria-hidden /> {next}
                </span>
              )}
            </li>
          ))}
        </ol>
      );
  }
}

const numbers = new Intl.NumberFormat("en", { maximumSignificantDigits: 4 });

type Of<Kind extends Drawing["kind"]> = Extract<Drawing, { kind: Kind }>;

/** Bars from one baseline, each with its value at the end. */
function Bars({ bars, unit }: Of<"bars">) {
  const values = bars.map(({ value }) => value);
  const most = Math.max(0, ...values);
  const least = Math.min(0, ...values);
  const share = (value: number) => (100 * value) / (most - least || 1);
  return (
    <div className="flex flex-col gap-2 text-sm">
      {unit && <p className="text-xs text-muted-foreground">{unit}</p>}
      <ul className="flex flex-col gap-3">
        {bars.map(({ label, value, note }, index) => (
          <li key={index} className="flex flex-col gap-1">
            <span className="break-words">
              {label}
              {note && <span className="text-muted-foreground"> · {note}</span>}
            </span>
            <span className="flex items-center gap-2">
              <span className="relative h-4 flex-1">
                <span
                  className={cn(
                    "absolute inset-y-0 bg-series-1",
                    value < 0 ? "rounded-l-sm" : "rounded-r-sm",
                  )}
                  style={{
                    left: `${share(Math.min(value, 0) - least)}%`,
                    width: `${share(Math.abs(value))}%`,
                  }}
                />
              </span>
              <span className="min-w-10 text-right tabular-nums">
                {numbers.format(value)}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Until the place it stands in is measured. */
const DEFAULT_WIDTH = 560;
const HEIGHT = 300;
const MARGIN = { top: 12, right: 16, bottom: 28, left: 52 };
const STROKES = ["stroke-series-1", "stroke-series-2", "stroke-series-3"];
const FILLS = ["bg-series-1", "bg-series-2", "bg-series-3"];

/** Round numbers that divide a range into about five parts. */
function ticks(from: number, to: number): number[] {
  const rough = (to - from) / 5 || 1;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].find((each) => each * power >= rough)! * power;
  const first = Math.ceil(from / step - 1e-9);
  const last = Math.floor(to / step + 1e-9);
  return Array.from({ length: last - first + 1 }, (_, i) => (first + i) * step);
}

function Curves({ x, y, curves, points }: Of<"curve">) {
  const [at, setAt] = useState<number | null>(null);
  // Drawn at its real width, so that the text stays readable on a phone.
  const ref = useRef<HTMLDivElement>(null);
  const width = useElementWidth(ref) || DEFAULT_WIDTH;
  const values = [
    ...curves.flatMap((curve) => curve.values),
    ...points.map((point) => point.y),
  ].filter((value) => value !== null);
  const low = Math.min(...values);
  const high = Math.max(...values);
  // A flat line still needs a height, and zero is worth seeing when it is near.
  const from = low > 0 && low < high / 2 ? 0 : low;
  const to = high > from ? high : from + 1;
  const left = (value: number) =>
    MARGIN.left +
    ((value - x.from) / (x.to - x.from)) * (width - MARGIN.left - MARGIN.right);
  const top = (value: number) =>
    HEIGHT -
    MARGIN.bottom -
    ((value - from) / (to - from)) * (HEIGHT - MARGIN.top - MARGIN.bottom);
  const last = curves[0]!.values.length - 1;
  const xAt = (index: number) => x.from + ((x.to - x.from) * index) / last;
  const path = (line: Array<number | null>) =>
    line
      .map((value, index) =>
        value === null
          ? ""
          : `${index === 0 || line[index - 1] === null ? "M" : "L"}${left(xAt(index)).toFixed(1)},${top(value).toFixed(1)}`,
      )
      .join("");
  const point = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const share =
      (((event.clientX - box.left) / box.width) * width - MARGIN.left) /
      (width - MARGIN.left - MARGIN.right);
    setAt(Math.round(Math.min(1, Math.max(0, share)) * last));
  };
  return (
    <div ref={ref} className="flex flex-col gap-2">
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {curves.map(({ label, values: line }, index) => (
          <li key={index} className="flex items-center gap-2">
            <span
              aria-hidden
              className={cn("h-0.5 w-4", FILLS[index % FILLS.length])}
            />
            {label}
            {at !== null && line[at] !== null && (
              <span className="tabular-nums">{numbers.format(line[at]!)}</span>
            )}
          </li>
        ))}
        {at !== null && (
          <li className="text-muted-foreground tabular-nums">
            at {numbers.format(xAt(at))}
          </li>
        )}
      </ul>
      {y && <p className="text-xs text-muted-foreground">{y}</p>}
      <svg
        viewBox={`0 0 ${width} ${HEIGHT}`}
        role="img"
        aria-label={`Curve of ${curves.map(({ label }) => label).join(", ")} over ${x.label}`}
        className="w-full touch-pan-y"
        onPointerMove={point}
        onPointerDown={point}
        onPointerLeave={() => setAt(null)}
      >
        {ticks(from, to).map((value) => (
          <g key={value}>
            <line
              x1={MARGIN.left}
              x2={width - MARGIN.right}
              y1={top(value)}
              y2={top(value)}
              className="stroke-border"
            />
            <text
              x={MARGIN.left - 8}
              y={top(value) + 4}
              textAnchor="end"
              className="fill-muted-foreground text-xs tabular-nums"
            >
              {numbers.format(value)}
            </text>
          </g>
        ))}
        {ticks(x.from, x.to).map((value) => (
          <text
            key={value}
            x={left(value)}
            y={HEIGHT - 8}
            textAnchor="middle"
            className="fill-muted-foreground text-xs tabular-nums"
          >
            {numbers.format(value)}
          </text>
        ))}
        {at !== null && (
          <line
            x1={left(xAt(at))}
            x2={left(xAt(at))}
            y1={MARGIN.top}
            y2={HEIGHT - MARGIN.bottom}
            className="stroke-muted-foreground"
          />
        )}
        {curves.map(({ values: line }, index) => (
          <path
            key={index}
            d={path(line)}
            fill="none"
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
            className={STROKES[index % STROKES.length]}
          />
        ))}
        {points.map(({ x: px, y: py, label }, index) => {
          const isRight = left(px) > width / 2;
          return (
            <g key={index}>
              <circle
                cx={left(px)}
                cy={top(py)}
                r={5}
                strokeWidth={2}
                className="fill-foreground stroke-card"
              />
              <text
                x={left(px) + (isRight ? -10 : 10)}
                y={top(py) - 8}
                textAnchor={isRight ? "end" : "start"}
                strokeWidth={4}
                paintOrder="stroke"
                className="fill-foreground stroke-card text-xs"
              >
                {label}
              </text>
            </g>
          );
        })}
      </svg>
      <p className="text-center text-xs text-muted-foreground">{x.label}</p>
    </div>
  );
}

function Tree({ nodes }: { nodes: TreeNode[] }) {
  return (
    <ul className="flex flex-col gap-2 text-sm">
      {nodes.map(({ edge, label, children }, index) => (
        <li key={index} className="flex flex-col gap-2">
          <span className="flex flex-wrap items-center gap-2">
            {edge && <span className="text-muted-foreground">{edge} →</span>}
            <span className="rounded-lg border bg-background px-3 py-1.5">
              {label}
            </span>
          </span>
          {children.length > 0 && (
            <div className="ml-3 border-l pl-4">
              <Tree nodes={children} />
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

import type { ReactNode } from "react";
import { counted, type RunStory } from "@/lib/run-story";
import { cn } from "@/lib/utils";

const BOX = { width: 180, height: 72 };
const GAP = { x: 114, y: 76 };

const LOOKS = {
  ai: "border-violet-500 bg-violet-500/10",
  code: "border-foreground/30 bg-muted",
  student: "border-orange-500 bg-orange-500/10",
  source: "rounded-3xl border-sky-500 bg-sky-500/10",
  stored: "rounded-3xl border-emerald-500 bg-emerald-500/10",
  dropped: "rounded-3xl border-dashed border-amber-500 bg-amber-500/10",
};

const WHO = { code: "our code", student: "the student" };

type Box = {
  id: string;
  at: [number, number];
  look: keyof typeof LOOKS;
  content: ReactNode;
};

const left = ([column]: Box["at"]) => column * (BOX.width + GAP.x);
const top = ([, row]: Box["at"]) => row * (BOX.height + GAP.y);

/** The steps of a run as boxes, with what went from one to the next. */
export function StoryDiagram({
  story: { steps, places, flows },
}: {
  story: RunStory;
}) {
  const boxes: Box[] = [
    ...steps.map(({ id, at, by, title, calls }, index) => ({
      id,
      at,
      look: by,
      content: (
        <a href={`#${id}`} className="underline-offset-2 hover:underline">
          <span className="font-medium">
            {index + 1}. {title}
          </span>
          <span className="block text-xs text-muted-foreground">
            {by === "ai" ? counted(calls.length, "AI call") : WHO[by]}
          </span>
        </a>
      ),
    })),
    ...places.map(({ id, at, kind, title }) => ({
      id,
      at,
      look: kind,
      content: title,
    })),
  ];
  const spots = new Map(boxes.map(({ id, at }) => [id, at]));
  const width = Math.max(...boxes.map(({ at }) => left(at))) + BOX.width;
  const height = Math.max(...boxes.map(({ at }) => top(at))) + BOX.height;
  const lines = flows.flatMap(({ from, to, what }) => {
    const start = spots.get(from);
    const end = spots.get(to);
    return start && end ? [{ ...line(start, end), what }] : [];
  });
  return (
    <div className="overflow-x-auto">
      <div className="relative mx-auto" style={{ width, height }}>
        <svg
          aria-hidden
          width={width}
          height={height}
          className="absolute inset-0 text-muted-foreground"
        >
          <defs>
            <marker
              id="arrow"
              viewBox="0 0 8 8"
              refX="7"
              refY="4"
              markerWidth="7"
              markerHeight="7"
              orient="auto"
            >
              <path d="M0 0 8 4 0 8z" fill="currentColor" />
            </marker>
          </defs>
          {lines.map(({ x1, y1, x2, y2 }, index) => (
            <line
              key={index}
              {...{ x1, y1, x2, y2 }}
              stroke="currentColor"
              markerEnd="url(#arrow)"
            />
          ))}
        </svg>
        {boxes.map(({ id, at, look, content }) => (
          <div
            key={id}
            className={cn(
              "absolute flex items-center justify-center rounded-lg border px-2 text-center text-sm leading-tight",
              LOOKS[look],
            )}
            style={{ ...BOX, left: left(at), top: top(at) }}
          >
            {content}
          </div>
        ))}
        {lines.map(({ x1, y1, x2, y2, what }, index) => (
          <span
            key={index}
            className={cn(
              "absolute w-max max-w-27 -translate-x-1/2 rounded bg-card px-1 text-center text-xs leading-tight",
              // Beside a flat arrow there is no room: a label on it would
              // hide it whole, with its head.
              y1 === y2 ? "-mt-1.5 -translate-y-full" : "-translate-y-1/2",
            )}
            style={{ left: (x1 + x2) / 2, top: (y1 + y2) / 2 }}
          >
            {what}
          </span>
        ))}
      </div>
    </div>
  );
}

/** From the edge of one box to the edge of another that faces it. */
function line(from: Box["at"], to: Box["at"]) {
  const x = left(from) + BOX.width / 2;
  const toX = left(to) + BOX.width / 2;
  if (from[1] === to[1]) {
    const y = top(from) + BOX.height / 2;
    const isRight = toX > x;
    return {
      x1: left(from) + (isRight ? BOX.width : 0),
      y1: y,
      x2: left(to) + (isRight ? 0 : BOX.width),
      y2: y,
    };
  }
  // Slanted arrows leave and arrive beside the middle, where the straight one is.
  const aside = Math.sign(toX - x) * (BOX.width / 3);
  return {
    x1: x + aside,
    y1: top(from) + BOX.height,
    x2: toX,
    y2: top(to),
  };
}

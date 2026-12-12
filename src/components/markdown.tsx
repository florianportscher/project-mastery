"use client";

import { createMathPlugin } from "@streamdown/math";
import { useEffect, useState } from "react";
import { type Components, Streamdown } from "streamdown";
import { cn } from "@/lib/utils";

/**
 * Streamdown plugins for AI answers. Math is rendered with KaTeX, whose CSS
 * the root layout loads once. Both `$...$` and `$$...$$` are math, because
 * models write inline LaTeX with single dollars.
 */
const markdownPlugins = {
  math: createMathPlugin({ singleDollarTextMath: true }),
};

/**
 * A `$` that opens a money amount (a digit follows, a space or the start
 * precedes) is escaped so it is not read as math, unless a `$` closes it on
 * the same line the way LaTeX does (not after a space, not before a digit):
 * `$1.6 \times 10^{-19}$ C` is math, `$5 and later $10` is money. Code is
 * left alone.
 */
function escapeMoney(source: string): string {
  return source
    .split(/(```[\s\S]*?```|`[^`\n]*`)/)
    .map((part, index) =>
      index % 2 === 1
        ? part
        : part.replace(
            /(^|\s)\$(?=\d)([^$\n]*[^\s$]\$(?!\d))?/g,
            (match, before: string, span?: string) =>
              span ? match : `${before}\\$`,
          ),
    )
    .join("");
}

/**
 * How streamed words appear: each fades in softly, one after another, so a
 * large chunk from the network reads as a smooth flow instead of a block that
 * drops in.
 */
const streamAnimation = {
  animation: "fadeIn",
  duration: 600,
  easing: "ease-out",
  stagger: 30,
} as const;

/**
 * Keeps each word's fade running when the next chunk arrives. Streamdown
 * re-renders the words it showed before with a 0 ms duration, which ends
 * their fade at once whenever chunks come faster than it lasts. Important,
 * because Streamdown's own rule sits outside Tailwind's layers.
 */
const keepFading = "[&_[data-sd-animate]]:[animation-duration:600ms]!";

/** How long the last words, with their stagger, take to fade in fully. */
const FADE_TAIL_MS = 1000;

/**
 * True while the text streams and for a moment after, so the last words
 * finish fading instead of appearing at once when the stream ends.
 */
function useFading(streaming: boolean) {
  const [fading, setFading] = useState(streaming);
  if (streaming && !fading) setFading(true);
  useEffect(() => {
    if (streaming || !fading) return;
    const timer = setTimeout(() => setFading(false), FADE_TAIL_MS);
    return () => clearTimeout(timer);
  }, [streaming, fading]);
  return fading;
}

type MarkdownProps = {
  /** Markdown source, possibly incomplete while it streams in. */
  children: string;
  /** True while tokens are still arriving: animates new words in. */
  streaming?: boolean;
  className?: string;
  /** Renderers that replace Streamdown's own, such as for links. */
  components?: Components;
};

/**
 * Renders markdown with LaTeX math, including partial streamed answers. Use
 * it for AI answers instead of AI Elements' `MessageResponse`, which keeps
 * the registry defaults (no single-dollar math).
 */
export function Markdown({
  children,
  streaming = false,
  className,
  components,
}: MarkdownProps) {
  const fading = useFading(streaming);
  return (
    <Streamdown
      className={cn(
        "size-full [&>*:first-child]:mt-0 [&>*:last-child]:mb-0",
        fading && keepFading,
        className,
      )}
      plugins={markdownPlugins}
      components={components}
      animated={streamAnimation}
      isAnimating={fading}
    >
      {escapeMoney(children)}
    </Streamdown>
  );
}

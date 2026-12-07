"use client";

import { createMathPlugin } from "@streamdown/math";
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
 * How streamed words appear: each fades in softly, one after another, so a
 * large chunk from the network reads as a smooth flow instead of a block that
 * drops in. The backlog cap lets that cascade trail the stream by up to a
 * second before it catches up.
 */
const streamAnimation = {
  animation: "fadeIn",
  duration: 600,
  easing: "ease-out",
  stagger: 30,
  maxBacklogMs: 1000,
} as const;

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
  return (
    <Streamdown
      className={cn(
        "size-full [&>*:first-child]:mt-0 [&>*:last-child]:mb-0",
        className,
      )}
      plugins={markdownPlugins}
      components={components}
      animated={streamAnimation}
      isAnimating={streaming}
    >
      {children}
    </Streamdown>
  );
}

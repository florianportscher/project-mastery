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
 * A `$` that opens a money amount (a digit follows, a space or the start
 * precedes) is escaped so it is not read as math. Code is left alone.
 */
function escapeMoney(source: string): string {
  return source
    .split(/(```[\s\S]*?```|`[^`\n]*`)/)
    .map((part, index) =>
      index % 2 === 1 ? part : part.replace(/(^|\s)\$(?=\d)/g, "$1\\\$"),
    )
    .join("");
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
  return (
    <Streamdown
      className={cn(
        "size-full [&>*:first-child]:mt-0 [&>*:last-child]:mb-0",
        className,
      )}
      plugins={markdownPlugins}
      components={components}
      animated
      isAnimating={streaming}
    >
      {escapeMoney(children)}
    </Streamdown>
  );
}

"use client";

import { createMathPlugin } from "@streamdown/math";
import { mermaid } from "@streamdown/mermaid";
import { type AllowedTags, type Components, Streamdown } from "streamdown";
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
 * `$1.6 \times 10^{-19}$ C` is math, `$5 and later $10` is money.
 */
const escapeMoney = (text: string) =>
  text.replace(
    /(^|\s)\$(?=\d)([^$\n]*[^\s$]\$(?!\d))?/g,
    (match, before: string, span?: string) => (span ? match : `${before}\\$`),
  );

/**
 * Puts a `$$` formula of several lines on one, unless both `$$` stand on
 * lines of their own: only then does Markdown find where it ends.
 */
const joinFormulas = (text: string) =>
  text.replace(/\$\$([^$]+)\$\$/g, (match, formula: string) => {
    const isBlock = /^[ \t]*\n[\s\S]*\n[ \t]*$/.test(formula);
    const isOne = !/\n\s*\n/.test(formula);
    return isBlock || !isOne
      ? match
      : ["", formula.trim().replace(/\s*\n\s*/g, " "), ""].join("$$");
  });

/** What a model wrote as Markdown can read it. Code is left alone. */
const readable = (source: string) =>
  source
    .split(/(```[\s\S]*?```|`[^`\n]*`)/)
    .map((part, index) =>
      index % 2 === 1 ? part : escapeMoney(joinFormulas(part)),
    )
    .join("");

type MarkdownProps = {
  /** Markdown source, possibly incomplete while it streams in. */
  children: string;
  /** True while tokens are still arriving: animates new words in. */
  streaming?: boolean;
  className?: string;
  /** Renderers that replace Streamdown's own, such as for links. */
  components?: Components;
  /** Tags beyond Streamdown's own that may stand in the text, with their attributes. */
  allowedTags?: AllowedTags;
  /** Draws a `mermaid` code block as a diagram. */
  diagrams?: boolean;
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
  allowedTags,
  diagrams = false,
}: MarkdownProps) {
  return (
    <Streamdown
      className={cn(
        "size-full [&>*:first-child]:mt-0 [&>*:last-child]:mb-0",
        className,
      )}
      plugins={diagrams ? { ...markdownPlugins, mermaid } : markdownPlugins}
      components={components}
      allowedTags={allowedTags}
      animated
      isAnimating={streaming}
    >
      {readable(children)}
    </Streamdown>
  );
}

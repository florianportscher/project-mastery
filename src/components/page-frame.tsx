import type { ReactNode } from "react";
import { PageHeader } from "@/components/page-header";
import { cn } from "@/lib/utils";

/**
 * How wide a page is: `reading` is one narrow column for text and lists,
 * `wide` holds tables and side-by-side panels, `canvas` fills the whole
 * area with something the page scrolls and zooms itself, such as a graph.
 */
type Variant = "reading" | "wide" | "canvas";

/** At most about 75 characters a line in the reading column. */
const WIDTH: Record<Exclude<Variant, "canvas">, string> = {
  reading: "max-w-2xl",
  wide: "max-w-6xl",
};

/** The margins every page shares, at every width. */
const PADDING = "px-4 py-6 sm:px-6 sm:py-8";

type PageFrameProps = {
  variant?: Variant;
  /** The page's heading; leave it out for a page whose content has its own. */
  title?: ReactNode;
  /** One line under the title. */
  description?: ReactNode;
  /** The page's main button and the quieter ones beside it. */
  actions?: ReactNode;
  /** Above the title, such as a back link. */
  eyebrow?: ReactNode;
  /** A bar under the scrolling page that stays at the bottom, such as a field to ask in. */
  footer?: ReactNode;
  children?: ReactNode;
  className?: string;
};

/**
 * A strip of a page that sits outside the frame's scroll area, such as the
 * Setup tabs or the Brief's conversation: the same width and side margins as
 * the frame, so it lines up with the page below it.
 */
export function FrameBand({
  variant = "wide",
  className,
  children,
}: {
  variant?: Exclude<Variant, "canvas">;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "mx-auto flex w-full min-w-0 flex-col px-4 sm:px-6",
        WIDTH[variant],
        className,
      )}
    >
      {children}
    </div>
  );
}

/**
 * The frame of every page inside the app: its scroll area, width, margins,
 * heading and the place for its actions. Pages set none of these
 * themselves, so every page lines up with the others.
 */
export function PageFrame({
  variant = "reading",
  title,
  description,
  actions,
  eyebrow,
  footer,
  children,
  className,
}: PageFrameProps) {
  const header = title !== undefined && (
    <PageHeader
      title={title}
      description={description}
      actions={actions}
      eyebrow={eyebrow}
    />
  );
  if (variant === "canvas") {
    return (
      <div
        data-frame="canvas"
        className={cn(
          "flex min-h-0 min-w-0 flex-1 flex-col gap-4 px-4 pt-6 pb-4 sm:px-6 sm:pt-8",
          className,
        )}
      >
        {header}
        <div className="flex min-h-0 flex-1 flex-col">{children}</div>
      </div>
    );
  }
  const body = (
    <div
      data-frame={variant}
      className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto"
    >
      <div
        className={cn(
          "mx-auto flex w-full flex-col gap-6",
          WIDTH[variant],
          PADDING,
          className,
        )}
      >
        {header}
        {children}
      </div>
    </div>
  );
  if (!footer) return body;
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      {body}
      <div className="border-t bg-background">
        <FrameBand variant={variant} className="relative py-2">
          {footer}
        </FrameBand>
      </div>
    </div>
  );
}

"use client";

import { useState, type ReactNode } from "react";

/**
 * A part that opens on click. What is inside is rendered on the first
 * opening, so a page with many long texts stays fast.
 */
export function Fold({
  summary,
  children,
  open = false,
  className,
  call = false,
}: {
  summary: ReactNode;
  children: ReactNode;
  open?: boolean;
  className?: string;
  /** Opened and closed together with the page's other calls. */
  call?: boolean;
}) {
  const [seen, setSeen] = useState(open);
  return (
    <details
      open={open}
      data-call={call || undefined}
      className={className}
      onToggle={(event) => {
        if (event.currentTarget.open) setSeen(true);
      }}
    >
      <summary className="cursor-pointer">{summary}</summary>
      {seen && children}
    </details>
  );
}

/** Opens or closes every model call of the page at once. */
export function OpenAllCalls() {
  const [open, setOpen] = useState(false);
  return (
    <button
      type="button"
      className="rounded-md border px-2 py-1 text-xs hover:bg-muted"
      onClick={() => {
        for (const call of document.querySelectorAll<HTMLDetailsElement>(
          "details[data-call]",
        ))
          call.open = !open;
        setOpen(!open);
      }}
    >
      {open ? "Close all model calls" : "Open all model calls"}
    </button>
  );
}

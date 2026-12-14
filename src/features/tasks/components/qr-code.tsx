"use client";

import { renderSVG } from "uqr";

/**
 * A QR code of this page's address, so a phone opens the same task. The
 * phone must be signed in; the code only carries the address. It is shown
 * after a click, so it is only ever drawn in the browser.
 */
export function QrCode() {
  const svg = renderSVG(window.location.href, { border: 2 });
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a data URL: an image runs no script.
    <img
      src={`data:image/svg+xml;utf8,${encodeURIComponent(svg)}`}
      alt="QR code of this task's address"
      className="size-44 rounded-md border bg-white"
    />
  );
}

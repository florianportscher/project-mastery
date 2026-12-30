"use client";

import { useState } from "react";
import { MaterialViewer } from "@/features/courses";

/** Opens a Material at a page, to compare it with what the app made of it. */
export function PageLink({
  materialId,
  name,
  from,
  to,
}: {
  materialId: string;
  name: string;
  from: number;
  to: number;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="cursor-pointer whitespace-nowrap tabular-nums underline underline-offset-4"
      >
        p. {from === to ? from : `${from}–${to}`}
      </button>
      {open && (
        <MaterialViewer
          material={{ id: materialId, name }}
          page={from}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

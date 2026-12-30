"use client";

import { useRef, useState, useTransition } from "react";
import type { ActionResult } from "@/lib/validation/action";

/** Runs one Server Action at a time and keeps its failure to show. */
export function useAction() {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // Known at once, while `pending` still waits for the next render.
  const running = useRef(false);
  const run = (action: () => Promise<ActionResult>, after?: () => void) => {
    if (running.current) return;
    running.current = true;
    startTransition(async () => {
      setError(null);
      try {
        const result = await action();
        if (result.ok) after?.();
        else setError(result.message);
      } catch {
        setError("Something went wrong. Please try again.");
      } finally {
        running.current = false;
      }
    });
  };
  return { run, pending, error };
}

"use client";

import { useState, useTransition } from "react";
import type { ActionResult } from "@/lib/validation/action";

/** Runs one Server Action at a time and keeps its failure to show. */
export function useAction() {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (action: () => Promise<ActionResult>, after?: () => void) =>
    startTransition(async () => {
      setError(null);
      try {
        const result = await action();
        if (result.ok) after?.();
        else setError(result.message);
      } catch {
        setError("Something went wrong. Please try again.");
      }
    });
  return { run, pending, error };
}

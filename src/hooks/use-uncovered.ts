"use client";

import { useSyncExternalStore } from "react";

const KEY = "developer-uncovered";
const CHANGED = "developer-uncovered-changed";

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGED, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGED, onChange);
  };
}

/** Whether this browser shows everything that is covered otherwise. */
export function useUncovered(): [boolean, (uncovered: boolean) => void] {
  const uncovered = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(KEY) === "yes",
    () => false,
  );
  return [
    uncovered,
    (value) => {
      if (value) localStorage.setItem(KEY, "yes");
      else localStorage.removeItem(KEY);
      window.dispatchEvent(new Event(CHANGED));
    },
  ];
}

"use client";

import { useEffect, useState } from "react";

/** The seconds until a moment, counting down; null before the page runs. */
export function useSecondsUntil(at: string | null): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    if (at === null) return;
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick);
    const timer = setInterval(tick, 500);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [at]);
  return at === null || now === null
    ? null
    : Math.max(0, Math.ceil((Date.parse(at) - now) / 1_000));
}

/** What the countdown to the preparation says. */
export const startText = (seconds: number | null) =>
  seconds === null
    ? "Preparation is about to start"
    : seconds === 0
      ? "Preparation is starting"
      : `Preparation starts in ${seconds} ${seconds === 1 ? "second" : "seconds"}`;

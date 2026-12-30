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

/** What the countdown to the preparation, or to an update of topics, says. */
export function startText(seconds: number | null, hasTopics = false): string {
  if (seconds === null || seconds === 0) {
    const when = seconds === null ? "about to start" : "starting";
    return hasTopics
      ? `The update of your topics is ${when}`
      : `Preparation is ${when}`;
  }
  const time = `${seconds} ${seconds === 1 ? "second" : "seconds"}`;
  return hasTopics
    ? `Your topics are updated in ${time}`
    : `Preparation starts in ${time}`;
}

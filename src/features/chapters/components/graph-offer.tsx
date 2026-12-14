"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useWideScreen } from "@/features/chapters/hooks/use-wide-screen";

/**
 * The session offers the graph once after a chapter, when ideas wait in
 * it and the screen is large enough. Skip is always there and stores
 * nothing: a reload offers the graph again. Without the offer, or after
 * Skip, the session goes on at `skipHref`, or shows `children` while its
 * next step is prepared.
 */
export function GraphOffer({
  graphHref,
  skipHref,
  waiting,
  children,
}: {
  graphHref: string;
  /** Where the session goes on; null while its next step is prepared. */
  skipHref: string | null;
  /** How many ideas wait in the graph. */
  waiting: number;
  children: ReactNode;
}) {
  const router = useRouter();
  const wide = useWideScreen();
  const [skipped, setSkipped] = useState(false);
  const goOn = wide === false || skipped;

  useEffect(() => {
    if (goOn && skipHref) router.replace(skipHref);
  }, [goOn, skipHref, router]);

  if (wide === null) return null;
  if (goOn) return skipHref ? null : children;
  return (
    <div className="flex flex-col items-start gap-3">
      <h1 className="text-lg font-semibold">Connect what you learned</h1>
      <p className="max-w-prose text-sm text-muted-foreground">
        {waiting === 1
          ? "1 new idea is waiting"
          : `${waiting} new ideas are waiting`}{" "}
        beside your graph. Put them in, group them and draw arrows that say what
        belongs to what. It takes a few minutes.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button asChild>
          <Link href={graphHref}>Open the graph</Link>
        </Button>
        <Button variant="outline" onClick={() => setSkipped(true)}>
          Skip
        </Button>
      </div>
    </div>
  );
}

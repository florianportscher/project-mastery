"use client";

import { CircleAlertIcon, Loader2Icon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** What a retry returns: a message when it failed again. */
type RetryResult = { ok: boolean; message?: string } | void;

/**
 * What a page shows when something failed: what failed, and Try again.
 * Without `onRetry`, Try again loads the page again.
 */
export function ErrorState({
  title,
  description,
  onRetry,
  heading: Heading = "h2",
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  onRetry?: () => RetryResult | Promise<RetryResult>;
  /** `h1` when it is the whole page. */
  heading?: "h1" | "h2";
  className?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);

  return (
    <div
      className={cn(
        "flex flex-col items-start gap-3 rounded-xl border border-destructive/40 bg-card px-5 py-6",
        className,
      )}
    >
      <div className="flex items-center gap-3">
        <CircleAlertIcon
          aria-hidden
          className="size-5 shrink-0 text-destructive"
        />
        <Heading className="font-medium">{title}</Heading>
      </div>
      {description && (
        <p className="text-sm text-muted-foreground">{description}</p>
      )}
      <Button
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            setMessage(null);
            if (!onRetry) return router.refresh();
            const result = await onRetry();
            if (result && !result.ok) setMessage(result.message ?? null);
          })
        }
      >
        {pending && <Loader2Icon className="animate-spin" />}
        Try again
      </Button>
      {message && (
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
      )}
    </div>
  );
}

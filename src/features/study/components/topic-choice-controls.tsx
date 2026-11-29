"use client";

import { ChevronDownIcon } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { MAX_SKIP_REASON_LENGTH } from "@/features/study/schemas";
import { setTopicChoice } from "@/features/study/server/actions";

type Choice = "pinned" | "skipped" | null;

const LABELS = { pinned: "In my plan", skipped: "Skip", normal: "Normal" };

/**
 * A Topic's plan menu: In my plan (pinned), Normal (no choice) and Skip.
 * Skip asks for an optional reason in a dialog and writes it to the
 * Brief's notes; the page says it didn't keep it when they are full.
 */
export function TopicChoiceControls({
  courseId,
  topicId,
  choice,
}: {
  courseId: string;
  topicId: string;
  choice: Choice;
}) {
  const [reason, setReason] = useState("");
  const [asking, setAsking] = useState(false);
  const [status, setStatus] = useState<
    { kind: "reason-lost" } | { kind: "error"; message: string } | null
  >(null);
  const [isPending, startTransition] = useTransition();

  function choose(next: Choice) {
    startTransition(async () => {
      const result = await setTopicChoice({
        courseId,
        topicId,
        choice: next,
        reason: next === "skipped" ? reason : undefined,
      });
      setAsking(false);
      if (!result.ok) {
        setStatus({ kind: "error", message: result.message });
        return;
      }
      setReason("");
      setStatus(result.data.reasonKept ? null : { kind: "reason-lost" });
    });
  }

  function pick(value: string) {
    if (value === "skipped") setAsking(true);
    else choose(value === "pinned" ? "pinned" : null);
  }

  return (
    <div className="flex flex-col gap-2">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={isPending}
            aria-label="Plan"
          >
            {LABELS[choice ?? "normal"]}
            <ChevronDownIcon />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <DropdownMenuRadioGroup
            value={choice ?? "normal"}
            onValueChange={pick}
          >
            <DropdownMenuRadioItem value="pinned">
              {LABELS.pinned}
            </DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="normal">
              {LABELS.normal}
            </DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="skipped">
              {LABELS.skipped}
            </DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={asking} onOpenChange={setAsking}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Skip this Topic?</DialogTitle>
            <DialogDescription>
              It leaves your plan. You can add a reason, which goes into your
              Brief&apos;s notes.
            </DialogDescription>
          </DialogHeader>
          <Input
            aria-label="Reason for skipping (optional)"
            placeholder="Reason for skipping (optional)"
            value={reason}
            maxLength={MAX_SKIP_REASON_LENGTH}
            onChange={(event) => setReason(event.target.value)}
          />
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setAsking(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={isPending}
              onClick={() => choose("skipped")}
            >
              Skip Topic
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {status?.kind === "reason-lost" && (
        <p role="status" className="text-sm text-muted-foreground">
          Skipped. Your reason wasn&apos;t kept: the Brief&apos;s notes are
          full.
        </p>
      )}
      {status?.kind === "error" && (
        <p role="alert" className="text-sm text-destructive">
          {status.message}
        </p>
      )}
    </div>
  );
}

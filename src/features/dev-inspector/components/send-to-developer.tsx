"use client";

import { useId, useState, useTransition, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { MAX_FLAG_NOTE_LENGTH } from "@/features/dev-inspector/schemas";
import { sendToDeveloper } from "@/features/dev-inspector/server/actions";

/**
 * Marks a Course's map build as gone wrong, with
 * an optional note. Reads "Sent" once sent. Shown to developers only: the
 * caller decides.
 */
export function SendToDeveloper({
  courseId,
  sessionId,
  buildStartedAt,
  sent: initiallySent,
}: {
  courseId: string;
  /** The session the page belongs to, for a session flag. */
  sessionId?: string;
  /** The `startedAt` of the build the page shows, for a map build flag. */
  buildStartedAt?: string;
  sent: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(initiallySent);

  if (sent) {
    return (
      <Button variant="outline" size="sm" disabled>
        Sent
      </Button>
    );
  }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          Send to developer
        </Button>
      </DialogTrigger>
      <DialogContent aria-describedby={undefined}>
        {/* Mounted per opening, so the note starts empty. */}
        <FlagForm
          courseId={courseId}
          sessionId={sessionId}
          buildStartedAt={buildStartedAt}
          onSent={() => {
            setSent(true);
            setOpen(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

function FlagForm({
  courseId,
  sessionId,
  buildStartedAt,
  onSent,
}: {
  courseId: string;
  sessionId?: string;
  buildStartedAt?: string;
  onSent: () => void;
}) {
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const noteId = useId();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    startTransition(async () => {
      const result = await sendToDeveloper({
        courseId,
        sessionId,
        buildStartedAt,
        note,
      });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      onSent();
    });
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>Send to developer</DialogTitle>
      </DialogHeader>
      <Field data-invalid={error !== null || undefined}>
        <FieldLabel htmlFor={noteId}>What felt wrong (optional)</FieldLabel>
        <Textarea
          id={noteId}
          value={note}
          maxLength={MAX_FLAG_NOTE_LENGTH}
          onChange={(event) => {
            setNote(event.target.value);
            setError(null);
          }}
        />
        {error && <FieldError>{error}</FieldError>}
      </Field>
      <DialogFooter>
        <DialogClose asChild>
          <Button type="button" variant="outline">
            Cancel
          </Button>
        </DialogClose>
        <Button type="submit" disabled={isPending}>
          {isPending && <Spinner data-icon="inline-start" />}
          Send
        </Button>
      </DialogFooter>
    </form>
  );
}

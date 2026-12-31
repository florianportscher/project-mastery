"use client";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

/**
 * Asks what files are that have the names of Materials: new versions of them
 * or others. Closing it uploads none of them.
 */
export function NewVersionDialog({
  names,
  onReplace,
  onKeepBoth,
  onClose,
}: {
  names: string[];
  onReplace: () => void;
  onKeepBoth: () => void;
  onClose: () => void;
}) {
  const isOne = names.length === 1;
  const listed = names.map((name) => `“${name}”`).join(", ");
  const answer = (upload: () => void) => () => {
    upload();
    onClose();
  };
  return (
    <Dialog
      open={names.length > 0}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {isOne
              ? "New version of this file?"
              : "New versions of these files?"}
          </DialogTitle>
          <DialogDescription className="break-words">
            You already have {listed}. A new version takes the place of the old
            one, and what you did in its topics stays.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={answer(onKeepBoth)}>
            Keep both
          </Button>
          <Button onClick={answer(onReplace)}>
            {isOne ? "Replace the old one" : "Replace the old ones"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

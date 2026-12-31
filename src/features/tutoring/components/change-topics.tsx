"use client";

import { PencilIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { SpokenTextarea } from "@/features/dictation";
import { Failure } from "@/features/tutoring/components/failure";
import { useAction } from "@/features/tutoring/hooks/use-action";
import { MAX_NOTE_LENGTH } from "@/features/tutoring/schemas";
import { changeTopics } from "@/features/tutoring/server/actions";

/** Lets the Student say what is wrong with the topics of one lecture. */
export function ChangeTopics({
  courseId,
  section: { id, title },
}: {
  courseId: string;
  section: { id: string; title: string };
}) {
  const [isOpen, setOpen] = useState(false);
  const [wish, setWish] = useState("");
  const [isSpeaking, setSpeaking] = useState(false);
  const { run, pending, error } = useAction();
  return (
    <>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={`Change the topics of ${title}`}
        title="Change these topics"
        className="text-muted-foreground"
        onClick={() => setOpen(true)}
      >
        <PencilIcon />
      </Button>
      <Dialog open={isOpen} onOpenChange={(open) => !pending && setOpen(open)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Change these topics</DialogTitle>
            <DialogDescription className="break-words">
              Say what is wrong with the topics of “{title}”. They are changed
              in less than a minute, and what you did in them stays.
            </DialogDescription>
          </DialogHeader>
          <SpokenTextarea
            courseId={courseId}
            aria-label="What should change?"
            placeholder="Split the second topic. Or: join the last two. Or: page 12 belongs to the topic before."
            rows={3}
            value={wish}
            maxLength={MAX_NOTE_LENGTH}
            onText={setWish}
            onBusyChange={setSpeaking}
          />
          <Failure message={error} />
          <DialogFooter>
            <Button
              disabled={pending || isSpeaking || wish.trim() === ""}
              onClick={() =>
                run(
                  () => changeTopics({ courseId, partId: id, wish }),
                  () => {
                    setOpen(false);
                    setWish("");
                  },
                )
              }
            >
              {pending && <Spinner />}
              Change them
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

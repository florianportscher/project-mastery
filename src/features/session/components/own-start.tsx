"use client";

import {
  CameraIcon,
  Loader2Icon,
  MessageCircleQuestionIcon,
} from "lucide-react";
import { useState, useTransition, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { ChapterText } from "@/features/chapters";
import { PhotoField, usePhotos } from "@/features/tasks";
import {
  askOwn,
  sendExercise,
  writeChapterAbout,
  type OwnReply,
} from "@/features/session/server/actions";

type Outcome = { ok: boolean; message?: string } | void;

/** Runs an action and keeps its failure message. */
function useAction() {
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const run = (action: () => Promise<Outcome>) =>
    startTransition(async () => {
      setMessage(null);
      const result = await action();
      if (result && !result.ok) setMessage(result.message ?? null);
    });
  return { pending, message, run };
}

/**
 * Starting with something of their own, beside Start on the plan: a
 * question, which is answered from the Materials with page links and
 * offers a chapter about it, or a photo of an exercise, which opens as a
 * task. Each opens in a dialog.
 */
export function OwnStart({
  courseId,
  owner,
}: {
  courseId: string;
  owner: string;
}) {
  return (
    <div className="flex flex-col gap-2">
      <OwnQuestion courseId={courseId} />
      <OwnExercise courseId={courseId} owner={owner} />
    </div>
  );
}

function OwnDialog({
  icon,
  title,
  description,
  children,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline" className="justify-start">
          {icon}
          {title}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}

function Failure({ message }: { message: string | null }) {
  return (
    message && (
      <p role="alert" className="text-sm text-destructive">
        {message}
      </p>
    )
  );
}

function OwnQuestion({ courseId }: { courseId: string }) {
  const { pending, message, run } = useAction();
  const [question, setQuestion] = useState("");
  const [asked, setAsked] = useState<string | null>(null);
  const [reply, setReply] = useState<OwnReply | null>(null);

  return (
    <OwnDialog
      icon={<MessageCircleQuestionIcon />}
      title="Ask your own question"
      description="The answer comes from your Materials, with links to their pages."
    >
      <label htmlFor="own-question" className="sr-only">
        Your question
      </label>
      <Textarea
        id="own-question"
        value={question}
        maxLength={4000}
        onChange={(event) => setQuestion(event.target.value)}
      />
      <Button
        className="self-start"
        disabled={pending || !question.trim()}
        onClick={() =>
          run(async () => {
            setReply(null);
            const result = await askOwn({ courseId, question });
            if (!result.ok) return result;
            setAsked(question);
            setReply(result.data);
          })
        }
      >
        {pending && <Loader2Icon className="animate-spin" />}
        Ask
      </Button>
      {reply && asked !== null && (
        <div aria-label="Reply" className="flex flex-col gap-3 text-sm">
          <ChapterText
            text={reply.reply}
            materials={reply.materials}
            pictures={{}}
          />
          {reply.kcIds.length > 0 && (
            <Button
              variant="outline"
              className="self-start"
              disabled={pending}
              onClick={() =>
                run(() =>
                  writeChapterAbout({
                    courseId,
                    question: asked,
                    kcIds: reply.kcIds,
                  }),
                )
              }
            >
              Write a chapter about it
            </Button>
          )}
        </div>
      )}
      <Failure message={message} />
    </OwnDialog>
  );
}

function OwnExercise({ courseId, owner }: { courseId: string; owner: string }) {
  const { pending, message, run } = useAction();
  const photos = usePhotos(owner, courseId);
  const busy = pending || photos.uploading;

  return (
    <OwnDialog
      icon={<CameraIcon />}
      title="Photo of an exercise"
      description="It opens as a task you can answer, with help and feedback."
    >
      <PhotoField photos={photos} disabled={busy} phone={false} />
      {photos.paths.length > 0 && (
        <Button
          className="self-start"
          disabled={busy}
          onClick={() =>
            run(() => sendExercise({ courseId, photos: photos.paths }))
          }
        >
          {pending && <Loader2Icon className="animate-spin" />}
          Send the exercise
        </Button>
      )}
      <Failure message={message} />
    </OwnDialog>
  );
}

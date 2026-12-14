"use client";

import { Loader2Icon } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ChapterText } from "@/features/chapters";
import { PhotoField, usePhotos } from "@/features/tasks";
import {
  askOwn,
  sendExercise,
  writeChapterAbout,
  type OwnReply,
} from "@/features/session/server/actions";

/**
 * Starting with something of their own, under the plan: a question, which
 * is answered from the Materials with page links and offers a chapter about
 * it, or a photo of an exercise, which opens as a task.
 */
export function OwnStart({
  courseId,
  owner,
}: {
  courseId: string;
  owner: string;
}) {
  const [pending, startTransition] = useTransition();
  const [question, setQuestion] = useState("");
  const [asked, setAsked] = useState<string | null>(null);
  const [reply, setReply] = useState<OwnReply | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const photos = usePhotos(owner, courseId);
  const busy = pending || photos.uploading;

  const run = (
    action: () => Promise<{ ok: boolean; message?: string } | void>,
  ) =>
    startTransition(async () => {
      setMessage(null);
      const result = await action();
      if (result && !result.ok) setMessage(result.message ?? null);
    });

  return (
    <section className="flex flex-col gap-4 border-t pt-6">
      <h2 className="text-sm font-semibold">Start with your own</h2>
      <div className="flex flex-col gap-2">
        <label htmlFor="own-question" className="text-sm text-muted-foreground">
          Ask a question about your Materials
        </label>
        <Textarea
          id="own-question"
          value={question}
          maxLength={4000}
          onChange={(event) => setQuestion(event.target.value)}
        />
        <Button
          className="self-start"
          variant="outline"
          disabled={busy || !question.trim()}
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
      </div>
      {reply && asked !== null && (
        <div aria-label="Reply" className="flex flex-col gap-3 text-sm">
          <ChapterText
            text={reply.reply}
            materials={reply.materials}
            pictures={{}}
          />
          {reply.kcIds.length > 0 && (
            <Button
              className="self-start"
              disabled={busy}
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
      <div className="flex flex-col gap-2">
        <p className="text-sm text-muted-foreground">
          Or add a photo of an exercise
        </p>
        <PhotoField photos={photos} disabled={busy} phone={false} />
        {photos.paths.length > 0 && (
          <Button
            className="self-start"
            disabled={busy}
            onClick={() =>
              run(() => sendExercise({ courseId, photos: photos.paths }))
            }
          >
            Send the exercise
          </Button>
        )}
      </div>
      {message && (
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
      )}
    </section>
  );
}

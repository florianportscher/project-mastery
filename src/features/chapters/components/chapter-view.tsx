"use client";

import { Loader2Icon, Undo2Icon, XIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ChapterText } from "@/features/chapters/components/chapter-text";
import type { ChapterView as Chapter } from "@/features/chapters/server/queries";
import {
  askAboutChapter,
  improveChapter,
  tryChapterAgain,
  undoChapterChange,
} from "@/features/chapters/server/actions";
import type { ActionResult } from "@/lib/validation/action";

/** How often the page asks for the chapter while it is written or checked. */
const POLL_MS = 1500;

const STATUS_LINE = {
  writing: "Still being checked",
  checking: "Still being checked",
  checked: "Checked",
  unchecked: "Couldn't be checked",
  failed: "Couldn't be written",
} as const;

/**
 * A chapter: its text as it is written, a line on how far its check is, a
 * text field to ask in, Shorter, More detail and Undo. The page polls the
 * stored chapter while it is written or checked, which survives a reload.
 * Marking a passage first makes the question, Shorter and More detail
 * about that passage.
 */
export function ChapterView({
  courseId,
  chapter,
  nextHref,
}: {
  courseId: string;
  chapter: Chapter;
  /** Where the session goes on once the Student has read the chapter. */
  nextHref?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [question, setQuestion] = useState("");
  const [passage, setPassage] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const article = useRef<HTMLElement>(null);
  const working = chapter.status === "writing" || chapter.status === "checking";

  useEffect(() => {
    if (!working) return;
    const timer = setInterval(() => router.refresh(), POLL_MS);
    return () => clearInterval(timer);
  }, [working, router]);

  // The marked passage is taken when the selection ends inside the text,
  // because clicking a button or the field clears it.
  const markPassage = () => {
    const selection = window.getSelection();
    const text = selection?.toString().trim();
    if (
      text &&
      selection?.anchorNode &&
      article.current?.contains(selection.anchorNode)
    )
      setPassage(text.slice(0, 2000));
  };

  const run = (action: () => Promise<ActionResult>, after?: () => void) =>
    startTransition(async () => {
      setMessage(null);
      const result = await action();
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      after?.();
      router.refresh();
    });
  const ids = { courseId, chapterId: chapter.id };

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-6">
      <p
        role="status"
        className="flex items-center gap-2 text-xs text-muted-foreground"
      >
        {working && <Loader2Icon className="size-3 animate-spin" />}
        {STATUS_LINE[chapter.status]}
      </p>

      {chapter.status === "failed" ? (
        <div className="flex flex-col items-start gap-3">
          <p className="text-sm">The chapter could not be written.</p>
          <Button
            disabled={pending}
            onClick={() => run(() => tryChapterAgain(ids))}
          >
            Try again
          </Button>
        </div>
      ) : (
        <article
          ref={article}
          onMouseUp={markPassage}
          onKeyUp={markPassage}
          onTouchEnd={markPassage}
          aria-label="Chapter"
        >
          {chapter.text === "" ? (
            <p className="text-sm text-muted-foreground">
              The chapter is being written. The first words appear in a few
              seconds.
            </p>
          ) : (
            <ChapterText
              text={chapter.text}
              materials={chapter.materials}
              pictures={chapter.pictures}
              streaming={chapter.status === "writing"}
            />
          )}
        </article>
      )}

      {chapter.reply && (
        <section
          aria-label="Reply"
          className="flex flex-col gap-1 rounded-md border bg-muted/40 p-3 text-sm"
        >
          {chapter.question && (
            <p className="font-medium">{chapter.question}</p>
          )}
          <ChapterText
            text={chapter.reply}
            materials={chapter.materials}
            pictures={chapter.pictures}
          />
        </section>
      )}

      {chapter.text !== "" && chapter.status !== "failed" && (
        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (!question.trim()) return;
            run(
              () => askAboutChapter({ ...ids, question, passage }),
              () => {
                setQuestion("");
                setPassage(null);
              },
            );
          }}
        >
          {passage && (
            <p className="flex items-start gap-2 rounded-md border px-2 py-1 text-xs text-muted-foreground">
              <span className="min-w-0 flex-1 truncate">
                Marked: “{passage}”
              </span>
              <button
                type="button"
                aria-label="Clear the marked passage"
                onClick={() => setPassage(null)}
              >
                <XIcon className="size-3" />
              </button>
            </p>
          )}
          <Textarea
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder={
              passage
                ? "Ask about the marked passage"
                : "Ask about the chapter, or mark a passage first"
            }
            aria-label="Your question"
            rows={2}
            disabled={working}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="submit"
              disabled={pending || working || !question.trim()}
            >
              {pending ? <Loader2Icon className="animate-spin" /> : null}
              Ask
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={pending || working}
              onClick={() =>
                run(
                  () => improveChapter({ ...ids, wish: "shorter", passage }),
                  () => setPassage(null),
                )
              }
            >
              Shorter
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={pending || working}
              onClick={() =>
                run(
                  () => improveChapter({ ...ids, wish: "longer", passage }),
                  () => setPassage(null),
                )
              }
            >
              More detail
            </Button>
            {chapter.canUndo && (
              <Button
                type="button"
                variant="ghost"
                disabled={pending}
                onClick={() => run(() => undoChapterChange(ids))}
              >
                <Undo2Icon />
                Undo
              </Button>
            )}
          </div>
          {message && (
            <p role="alert" className="text-sm text-destructive">
              {message}
            </p>
          )}
        </form>
      )}
      {nextHref && chapter.text !== "" && chapter.status !== "failed" && (
        <Button asChild variant="outline" className="self-start">
          <Link href={nextHref}>Go on to the tasks</Link>
        </Button>
      )}
      {chapter.status === "failed" && message && (
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
      )}
    </div>
  );
}

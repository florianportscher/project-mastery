"use client";

import {
  CornerDownRightIcon,
  Loader2Icon,
  MessageSquareIcon,
  Undo2Icon,
  XIcon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import { ErrorState } from "@/components/error-state";
import { PageFrame } from "@/components/page-frame";
import { WaitingState } from "@/components/waiting-state";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ChapterText } from "@/features/chapters/components/chapter-text";
import { visibleText } from "@/features/chapters/domain/passage";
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
  writing: "Being written",
  checking: "Being checked",
  checked: "Checked",
  unchecked: "Couldn't be checked",
  failed: "Couldn't be written",
} as const;

/**
 * A chapter: its text as it is written, a line on how far its check is, and
 * a text field that stays at the bottom of the screen to ask in, with
 * Shorter, More detail and Undo. The reply opens above the field and
 * covers the text instead of moving it. The page polls the stored chapter
 * while it is written or checked, which survives a reload. Marking a
 * passage offers to ask about it, and makes the question, Shorter and More
 * detail about that passage.
 */
export function ChapterView({
  courseId,
  chapter,
  goOn,
  developer,
}: {
  courseId: string;
  chapter: Chapter;
  /** Goes on to the tasks once the Student has read the chapter. */
  goOn?: (input: { courseId: string }) => Promise<ActionResult>;
  /** Send to developer, for developers only. */
  developer?: ReactNode;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [question, setQuestion] = useState("");
  const [passage, setPassage] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [replyOpen, setReplyOpen] = useState(false);
  const [focused, setFocused] = useState(false);
  /** Where the offer to ask about the marked passage stands on the screen. */
  const [offer, setOffer] = useState<{ top: number; left: number } | null>(
    null,
  );
  const article = useRef<HTMLElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const working = chapter.status === "writing" || chapter.status === "checking";

  useEffect(() => {
    if (!working) return;
    const timer = setInterval(() => router.refresh(), POLL_MS);
    return () => clearInterval(timer);
  }, [working, router]);

  // The offer belongs to a spot in the text, which a scroll moves away from.
  useEffect(() => {
    if (!offer) return;
    const hide = () => setOffer(null);
    window.addEventListener("scroll", hide, { capture: true, once: true });
    return () => window.removeEventListener("scroll", hide, { capture: true });
  }, [offer]);

  // The marked passage is taken when the selection ends inside the text,
  // because clicking a button or the field clears it.
  const markPassage = () => {
    const selection = window.getSelection();
    if (
      !selection ||
      selection.rangeCount === 0 ||
      !selection.anchorNode ||
      !article.current?.contains(selection.anchorNode)
    )
      return;
    const range = selection.getRangeAt(0);
    const text = visibleText(range.cloneContents());
    if (!text) return;
    setPassage(text.slice(0, 2000));
    const rect = range.getBoundingClientRect();
    setOffer({ top: Math.max(rect.top - 40, 8), left: rect.left });
  };

  const expanded = focused || question !== "" || passage !== null;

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

  const waiting = chapter.text === "" && working;
  return (
    <PageFrame>
      {chapter.status !== "failed" && !waiting && (
        <p
          role="status"
          className="flex items-center gap-2 text-xs text-muted-foreground"
        >
          {working && <Loader2Icon className="size-3 animate-spin" />}
          {STATUS_LINE[chapter.status]}
        </p>
      )}

      {chapter.status === "failed" ? (
        <ErrorState
          heading="h1"
          title="The chapter could not be written."
          onRetry={async () => {
            const result = await tryChapterAgain(ids);
            if (result.ok) router.refresh();
            return result;
          }}
        />
      ) : waiting ? (
        <WaitingState
          heading="h1"
          title="The chapter is being written"
          description="The text appears in a few seconds."
        >
          <div className="flex flex-col gap-2 text-sm">
            <p className="text-muted-foreground">This chapter will teach:</p>
            <ul className="list-disc pl-5">
              {chapter.kcNames.map((name) => (
                <li key={name}>{name}</li>
              ))}
            </ul>
          </div>
        </WaitingState>
      ) : (
        <article
          ref={article}
          onMouseUp={markPassage}
          onKeyUp={markPassage}
          onTouchEnd={markPassage}
          aria-label="Chapter"
        >
          <ChapterText
            text={chapter.text}
            materials={chapter.materials}
            pictures={chapter.pictures}
            streaming={chapter.status === "writing"}
          />
        </article>
      )}

      {goOn && chapter.text !== "" && chapter.status !== "failed" && (
        <Button
          className="self-start"
          disabled={pending}
          onClick={() => run(() => goOn({ courseId }))}
        >
          Go on to the tasks
        </Button>
      )}
      {developer}

      {offer && (
        <Button
          type="button"
          size="sm"
          style={{ position: "fixed", top: offer.top, left: offer.left }}
          className="z-30 shadow-md"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            setOffer(null);
            field.current?.focus({ preventScroll: true });
          }}
        >
          <MessageSquareIcon />
          Ask about this
        </Button>
      )}

      {chapter.text !== "" && chapter.status !== "failed" && (
        <div className="sticky bottom-0 z-20 -mx-4 -mb-6 border-t bg-background px-4 py-2 sm:-mx-6 sm:-mb-8 sm:px-6">
          {chapter.reply && replyOpen && (
            <section
              aria-label="Reply"
              className="absolute inset-x-4 bottom-full mb-2 flex max-h-[40vh] flex-col gap-1 overflow-y-auto rounded-md border bg-background p-3 text-sm shadow-lg sm:inset-x-6"
            >
              <div className="flex items-start gap-2">
                {chapter.question && (
                  <p className="min-w-0 flex-1 font-medium">
                    {chapter.question}
                  </p>
                )}
                <button
                  type="button"
                  aria-label="Close the reply"
                  className="ml-auto"
                  onClick={() => setReplyOpen(false)}
                >
                  <XIcon className="size-4" />
                </button>
              </div>
              <ChapterText
                text={chapter.reply}
                materials={chapter.materials}
                pictures={chapter.pictures}
              />
            </section>
          )}
          <form
            className="flex flex-col gap-2"
            onFocus={() => setFocused(true)}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget))
                setFocused(false);
            }}
            onSubmit={(event) => {
              event.preventDefault();
              if (!question.trim()) return;
              run(
                () => askAboutChapter({ ...ids, question, passage }),
                () => {
                  setQuestion("");
                  setPassage(null);
                  setReplyOpen(true);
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
            <div className="flex items-end gap-2">
              <Textarea
                ref={field}
                value={question}
                onChange={(event) => setQuestion(event.target.value)}
                placeholder={
                  passage
                    ? "Ask about the marked passage"
                    : "Ask about the chapter, or mark a passage first"
                }
                aria-label="Your question"
                rows={expanded ? 3 : 1}
                className="min-h-0 resize-none"
                disabled={working}
              />
              <Button
                type="submit"
                variant="outline"
                disabled={pending || working || !question.trim()}
              >
                {pending ? <Loader2Icon className="animate-spin" /> : null}
                Ask
              </Button>
            </div>
            {/* Undo and Last reply come first: focus makes Shorter and More detail appear after them, and a button that moves under the pointer swallows the click. */}
            {(expanded || chapter.canUndo || (chapter.reply && !replyOpen)) && (
              <div className="flex flex-wrap items-center gap-2">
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
                {chapter.reply && !replyOpen && (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => setReplyOpen(true)}
                  >
                    <CornerDownRightIcon />
                    Last reply
                  </Button>
                )}
                {expanded && (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={pending || working}
                      onClick={() =>
                        run(
                          () =>
                            improveChapter({
                              ...ids,
                              wish: "shorter",
                              passage,
                            }),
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
                          () =>
                            improveChapter({ ...ids, wish: "longer", passage }),
                          () => setPassage(null),
                        )
                      }
                    >
                      More detail
                    </Button>
                  </>
                )}
              </div>
            )}
            {message && (
              <p role="alert" className="text-sm text-destructive">
                {message}
              </p>
            )}
          </form>
        </div>
      )}
    </PageFrame>
  );
}

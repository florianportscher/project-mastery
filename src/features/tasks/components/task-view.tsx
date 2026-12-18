"use client";

import { Loader2Icon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { Markdown } from "@/components/markdown";
import { PageFrame } from "@/components/page-frame";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { MaterialPicture } from "@/features/courses";
import { UNSURE_MESSAGE } from "@/features/tasks/domain/feedback-parts";
import { PhotoField } from "@/features/tasks/components/photo-field";
import { TaskFeedback } from "@/features/tasks/components/task-feedback";
import { usePhotos } from "@/features/tasks/hooks/use-photos";
import {
  correct,
  correctReading,
  disputeVerdict,
  getHelp,
  handIn,
  leaveAnswer,
  openSolution,
} from "@/features/tasks/server/actions";
import type { TaskPage } from "@/features/tasks/server/queries";
import type { ActionResult } from "@/lib/validation/action";

const VERDICTS: Record<string, string> = {
  right: "Right",
  slip: "A slip, counts as right",
  with_help: "With help",
  wrong: "Not right",
  open: "Not shown",
  untestable: "Can't be tested in writing",
};

/**
 * A task: its statement with pictures, the answer as text or photos, hints
 * and side questions, the feedback with its one correction, the solution,
 * and, once settled, each verdict with "That's not right".
 */
export function TaskView({
  courseId,
  planHref,
  sessionHref,
  progress,
  task,
  developer,
}: {
  courseId: string;
  planHref: string;
  /** Where the session goes on after this task. */
  sessionHref: string;
  /** Null for a task outside the open session. */
  progress: { index: number; total: number; last: boolean } | null;
  task: TaskPage;
  /** Send to developer, for developers only. */
  developer?: ReactNode;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [question, setQuestion] = useState("");
  const photos = usePhotos(task.owner, courseId);
  const ids = { courseId, taskId: task.id };
  const answering = task.stage === "answering";
  const busy = pending || photos.uploading;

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
  const sent = () => {
    setText("");
    photos.clear();
  };

  return (
    <PageFrame
      title={progress ? `Task ${progress.index} of ${progress.total}` : "Task"}
      description={task.origin}
    >
      <div className="flex flex-col gap-3">
        <article aria-label="Task" className="text-sm">
          <Markdown>{task.statement}</Markdown>
        </article>
        {task.pictures.map((picture) => (
          <div
            key={`${picture.materialId}-${picture.page}-${picture.description}`}
            className="my-2 max-w-xl"
          >
            <MaterialPicture
              materialId={picture.materialId}
              page={picture.page}
              box={picture.box}
              description={picture.description}
            />
          </div>
        ))}
      </div>

      {task.help.length > 0 && (
        <section aria-label="Help" className="flex flex-col gap-2">
          {task.help.map((entry, index) => (
            <div
              key={index}
              className="flex flex-col gap-1 rounded-md border bg-muted/40 p-3 text-sm"
            >
              {entry.question && (
                <p className="font-medium">{entry.question}</p>
              )}
              <Markdown>{entry.reply}</Markdown>
            </div>
          ))}
        </section>
      )}

      {!answering && (
        <section aria-label="Your answer" className="flex flex-col gap-2">
          <h2 className="text-sm font-semibold">Your answer</h2>
          {task.typed && (
            <p className="text-sm whitespace-pre-wrap">{task.typed}</p>
          )}
          <div className="flex flex-wrap gap-2">
            {task.photos.map((photo) => (
              // eslint-disable-next-line @next/next/no-img-element -- a signed link to the Student's own photo.
              <img
                key={photo.path}
                src={photo.url}
                alt="Your photo"
                className="max-h-48 rounded-md border"
              />
            ))}
          </div>
          {task.read !== null && !task.corrected && (
            <ReadingField
              key={task.read}
              read={task.read}
              disabled={busy}
              onSend={(read) => run(() => correctReading({ ...ids, read }))}
            />
          )}
        </section>
      )}

      {task.feedback && task.unsure && (
        <p className="text-sm text-muted-foreground">{UNSURE_MESSAGE}</p>
      )}
      {task.feedback && (
        <TaskFeedback
          title="Feedback"
          parts={task.parts}
          lines={task.feedback}
        />
      )}
      {task.corrected && (
        <TaskFeedback
          title="After your correction"
          parts={task.parts}
          lines={task.corrected}
        />
      )}

      {task.solution !== null && (
        <section aria-label="Solution" className="flex flex-col gap-1">
          <h2 className="text-sm font-semibold">Solution</h2>
          <Markdown>{task.solution}</Markdown>
        </section>
      )}

      {task.stage === "settled" && (
        <section aria-label="Verdicts" className="flex flex-col gap-2">
          <h2 className="text-sm font-semibold">What counts</h2>
          <ul className="flex flex-col gap-2">
            {task.results.map((result) => (
              <li
                key={result.id}
                className="flex flex-col gap-2 rounded-lg border px-3 py-2 text-sm sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <span className="font-medium">{result.name}</span>
                  {": "}
                  {result.disputed
                    ? "Taken out of the count"
                    : (VERDICTS[result.verdict] ?? result.verdict)}
                  {result.mistake && !result.disputed && (
                    <div className="text-muted-foreground">
                      <Markdown>{result.mistake}</Markdown>
                    </div>
                  )}
                </div>
                {!result.disputed && result.verdict !== "untestable" && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="self-start sm:self-auto"
                    disabled={busy}
                    onClick={() =>
                      run(() => disputeVerdict({ ...ids, resultId: result.id }))
                    }
                  >
                    That&apos;s not right
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {task.stage !== "settled" && (
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            const action = answering ? handIn : correct;
            run(
              () =>
                action({
                  ...ids,
                  text: text.trim() || null,
                  photos: photos.paths,
                }),
              sent,
            );
          }}
        >
          <h2 className="text-sm font-semibold">
            {answering ? "Your answer" : "Correct your answer, once"}
          </h2>
          <Textarea
            value={text}
            onChange={(event) => setText(event.target.value)}
            aria-label={answering ? "Your answer" : "Your correction"}
            placeholder={
              answering
                ? "Type your answer, or add photos of your work"
                : "Type what you changed, or add photos"
            }
            rows={6}
          />
          <PhotoField photos={photos} disabled={busy} phone={answering} />
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="submit"
              disabled={busy || (!text.trim() && photos.paths.length === 0)}
            >
              {pending && <Loader2Icon className="animate-spin" />}
              {answering ? "Hand in" : "Send the correction"}
            </Button>
            {answering && (
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() =>
                  run(() => getHelp({ ...ids, question: null, answer: text }))
                }
              >
                Give me a hint
              </Button>
            )}
            {!answering && (
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => run(() => leaveAnswer(ids))}
              >
                Leave it as it is
              </Button>
            )}
            {task.solution === null && (
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => run(() => openSolution(ids))}
              >
                Show the solution
              </Button>
            )}
          </div>
        </form>
      )}

      {answering && (
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (!question.trim()) return;
            run(
              () => getHelp({ ...ids, question, answer: text }),
              () => setQuestion(""),
            );
          }}
        >
          <Textarea
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            aria-label="Your question about the task"
            placeholder="Ask about the task"
            rows={2}
          />
          <Button
            type="submit"
            variant="outline"
            disabled={busy || !question.trim()}
          >
            Ask
          </Button>
        </form>
      )}

      {task.stage === "settled" && (
        <div className="flex flex-wrap items-center gap-3">
          {task.solution === null && (
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => run(() => openSolution(ids))}
            >
              Show the solution
            </Button>
          )}
          {progress && (
            <Button asChild>
              <Link href={sessionHref}>
                {progress.last ? "Finish the session" : "Next task"}
              </Link>
            </Button>
          )}
          <Button asChild variant="outline">
            <Link href={planHref}>Back to the plan</Link>
          </Button>
        </div>
      )}

      {developer}
      {message && (
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
      )}
    </PageFrame>
  );
}

/** What the AI read from the photos, which the Student may correct. */
function ReadingField({
  read,
  disabled,
  onSend,
}: {
  read: string;
  disabled: boolean;
  onSend: (read: string) => void;
}) {
  const [value, setValue] = useState(read);
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor="read" className="text-xs text-muted-foreground">
        What was read from your photos. Correct it if it is wrong.
      </label>
      <Textarea
        id="read"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        rows={4}
      />
      <div aria-label="How it reads" className="text-sm">
        <Markdown>{value}</Markdown>
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="self-start"
        disabled={disabled || !value.trim() || value === read}
        onClick={() => onSend(value)}
      >
        Judge it again
      </Button>
    </div>
  );
}

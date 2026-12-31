"use client";

import { useState } from "react";
import { Markdown } from "@/components/markdown";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { MaterialPicture } from "@/features/courses";
import { MAX_ANSWER_LENGTH } from "@/features/tutoring/schemas";
import type { TaskView } from "@/features/tutoring/types";

const VERDICTS = {
  correct: { text: "Solved", variant: "default" },
  wrong: { text: "Not solved", variant: "secondary" },
  unclear: { text: "Not clear", variant: "secondary" },
} as const;

/** The task before the chapter, with the answer and what the tutor says. */
export function TaskCard({
  task,
  isOpen,
  isFolded,
  pending,
  onAnswer,
  onSkip,
}: {
  task: TaskView;
  /** Whether it waits for an answer. */
  isOpen: boolean;
  /** Whether the chapter is what counts now. */
  isFolded: boolean;
  pending: boolean;
  onAnswer: (answer: string) => void;
  onSkip: () => void;
}) {
  const [answer, setAnswer] = useState("");
  const content = (
    <div className="flex flex-col gap-4">
      <Markdown>{task.text}</Markdown>
      {task.figures.map(({ document, page, materialId, pictures }) => {
        const name = `${document} p. ${page}`;
        return (
          <figure key={name} className="flex flex-col gap-2">
            <MaterialPicture
              materialId={materialId}
              page={page}
              pictures={pictures}
              label={name}
            />
            <figcaption className="text-xs text-muted-foreground">
              {name}
            </figcaption>
          </figure>
        );
      })}
      {task.source && (
        <p className="text-xs text-muted-foreground">
          From your material: {task.source}
        </p>
      )}
      {isOpen && (
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (!pending && answer.trim()) onAnswer(answer);
          }}
        >
          <Textarea
            aria-label="Your answer"
            placeholder="Your answer, with the way to it"
            rows={6}
            value={answer}
            maxLength={MAX_ANSWER_LENGTH}
            onChange={(event) => setAnswer(event.target.value)}
          />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={pending || !answer.trim()}>
              Check my answer
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={pending}
              onClick={onSkip}
            >
              I don&apos;t know how, go to the chapter
            </Button>
          </div>
        </form>
      )}
      {task.answer && (
        <div className="flex flex-col gap-1">
          <h3 className="text-sm font-medium">Your answer</h3>
          <p className="rounded-xl bg-muted px-4 py-2 break-words whitespace-pre-wrap">
            {task.answer}
          </p>
        </div>
      )}
      {task.verdict && (
        <div role="status" className="flex flex-col items-start gap-2">
          <Badge variant={VERDICTS[task.verdict].variant}>
            {VERDICTS[task.verdict].text}
            {task.verdict === "correct" && task.helped && " with help"}
          </Badge>
          {task.feedback && <Markdown>{task.feedback}</Markdown>}
        </div>
      )}
    </div>
  );
  const frame = "rounded-xl border bg-card p-4";
  return isFolded ? (
    <details className={frame}>
      <summary className="cursor-pointer text-sm font-medium">
        The task you tried before
      </summary>
      <div className="pt-4">{content}</div>
    </details>
  ) : (
    <section aria-label="Task" className={frame}>
      {content}
    </section>
  );
}

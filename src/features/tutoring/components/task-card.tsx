"use client";

import { useState, type ReactNode } from "react";
import { Markdown } from "@/components/markdown";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MaterialPicture } from "@/features/courses";
import { SpokenTextarea } from "@/features/dictation";
import { Line } from "@/features/tutoring/components/line";
import { isOpenTask } from "@/features/tutoring/domain/session";
import { MAX_ANSWER_LENGTH } from "@/features/tutoring/schemas";
import type { TaskView } from "@/features/tutoring/types";

const VERDICTS = {
  correct: { text: "Solved", variant: "default" },
  wrong: { text: "Not solved", variant: "secondary" },
  unclear: { text: "Not clear", variant: "secondary" },
} as const;
const HEARD = {
  correct: { text: "The core is there", variant: "default" },
  wrong: { text: "Something isn't right yet", variant: "secondary" },
  unclear: { text: "Something is missing", variant: "secondary" },
} as const;

const TEXTS = {
  try: {
    label: "Task",
    past: "Before the chapter",
    field: "Your answer, with the way to it",
    send: "Check my answer",
  },
  explain: {
    label: "Explain it from memory",
    past: "What you explained",
    field: "Say or write it in your own words",
    send: "That's my explanation",
  },
  practise: {
    label: "New task",
    past: "After the chapter",
    field: "Your answer, with the way to it",
    send: "Check my answer",
  },
};

/**
 * A task, or the question to explain from memory, with everything the Student
 * answered to it and what the tutor said.
 */
export function TaskCard({
  courseId,
  task,
  isCurrent,
  isPast,
  pending,
  onAnswer,
  actions,
  questions = [],
}: {
  courseId: string;
  task: TaskView;
  /** Whether the topic is at this task. */
  isCurrent: boolean;
  /** Whether it stands among what the Student did before. */
  isPast: boolean;
  pending: boolean;
  /** Sends the answer and calls `sent` once it has arrived. */
  onAnswer: (answer: string, sent: () => void) => void;
  /** What else the Student can do while it is open. */
  actions?: ReactNode;
  /** What to explain along, so that no part is forgotten. */
  questions?: readonly string[];
}) {
  const [answer, setAnswer] = useState("");
  const [isSpeaking, setSpeaking] = useState(false);
  const { kind, earlier } = task;
  const text = TEXTS[kind];
  const isExplanation = kind === "explain";
  const canSend = !pending && !isSpeaking && answer.trim() !== "";
  const isOpen = isCurrent && isOpenTask(task);
  const content = (
    <div className="flex flex-col gap-4">
      {isExplanation ? (
        <div className="flex flex-col gap-1">
          <Line className="font-medium">{task.text}</Line>
          <p className="text-sm text-muted-foreground">
            {questions.length > 0
              ? "Explain it in one piece, without looking it up. Everyday words are fine. These questions are there so that you don't forget a part:"
              : "Explain it without looking it up: what the answer is, why the idea works, and when one uses it. Everyday words are fine."}
          </p>
          {questions.length > 0 && (
            <ul
              aria-label="Questions to explain along"
              className="list-disc pl-5 text-sm"
            >
              {questions.map((question) => (
                <li key={question}>
                  <Line>{question}</Line>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <Markdown>{task.text}</Markdown>
      )}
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
      {earlier.map((each, index) => (
        <Answered
          key={index}
          {...each}
          isExplanation={isExplanation}
          isNews={isOpen && index === earlier.length - 1}
        />
      ))}
      {task.answer && (
        <Answered {...task} isExplanation={isExplanation} isNews />
      )}
      {isOpen && (
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (!canSend) return;
            // A task's answer stays, to be corrected if it wasn't right.
            onAnswer(answer, () => isExplanation && setAnswer(""));
          }}
        >
          <SpokenTextarea
            courseId={courseId}
            aria-label="Your answer"
            placeholder={text.field}
            className="min-h-32"
            value={answer}
            maxLength={MAX_ANSWER_LENGTH}
            onText={setAnswer}
            onBusyChange={setSpeaking}
          />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={!canSend}>
              {isExplanation && earlier.length > 0 ? "Answer" : text.send}
            </Button>
            {actions}
          </div>
        </form>
      )}
      {task.isGivenUp && task.solution && (
        <div className="flex flex-col gap-1">
          <h3 className="text-sm font-medium">The solution</h3>
          <Markdown>{task.solution}</Markdown>
        </div>
      )}
    </div>
  );
  return (
    <section
      aria-label={isPast ? text.past : text.label}
      className={isPast ? undefined : "rounded-xl border bg-card p-4"}
    >
      {(isPast || kind !== "try") && (
        <h2 className="pb-3 text-sm font-medium text-muted-foreground">
          {isPast ? text.past : text.label}
        </h2>
      )}
      {content}
    </section>
  );
}

/** One answer and what the tutor said about it, once it has. */
function Answered({
  answer,
  verdict,
  feedback,
  helped = false,
  isExplanation,
  isNews,
}: Pick<TaskView, "answer" | "verdict" | "feedback"> & {
  helped?: boolean;
  isExplanation: boolean;
  isNews: boolean;
}) {
  const said = verdict && (isExplanation ? HEARD : VERDICTS)[verdict];
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h3 className="text-sm font-medium">
          {isExplanation ? "You said" : "Your answer"}
        </h3>
        <p className="rounded-xl bg-muted px-4 py-2 break-words whitespace-pre-wrap">
          {answer}
        </p>
      </div>
      {said && (
        <div
          role={isNews ? "status" : undefined}
          className="flex flex-col items-start gap-2"
        >
          <Badge variant={said.variant}>
            {said.text}
            {verdict === "correct" && !isExplanation && helped && " with help"}
          </Badge>
          {feedback && <Markdown>{feedback}</Markdown>}
        </div>
      )}
    </div>
  );
}

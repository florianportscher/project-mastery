"use client";

import { Loader2Icon } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Markdown } from "@/components/markdown";
import { answerQuickQuestions } from "@/features/session/server/actions";
import type { SessionQuestions } from "@/features/session/server/queries";

const RATINGS = [
  { value: "new", label: "New to me" },
  { value: "seen", label: "Seen it before" },
  { value: "can_do", label: "I can do this" },
] as const;

/**
 * The quick questions before a chapter: one or two multiple-choice
 * questions with "I don't know" as a choice, which only shape the chapter.
 * Instead, the Student can say how well they know it.
 */
export function QuickQuestions({
  courseId,
  session,
}: {
  courseId: string;
  session: SessionQuestions;
}) {
  const [pending, startTransition] = useTransition();
  // The chosen index per question; -1 is "I don't know".
  const [chosen, setChosen] = useState<Record<string, number>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [at, setAt] = useState(0);
  const question = session.questions[at];
  const last = at === session.questions.length - 1;

  const send = (rating: (typeof RATINGS)[number]["value"] | null) =>
    startTransition(async () => {
      setMessage(null);
      const result = await answerQuickQuestions({
        courseId,
        sessionId: session.sessionId,
        rating,
        answers: session.questions.map((q) => ({
          taskId: q.id,
          choice:
            chosen[q.id] === undefined || chosen[q.id] === -1
              ? null
              : chosen[q.id]!,
        })),
      });
      if (result && !result.ok) setMessage(result.message);
    });

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 py-6">
      <div>
        <h1 className="text-lg font-semibold">Before the chapter</h1>
        <p className="text-sm text-muted-foreground">
          These only shape the chapter. There is no wrong answer.
        </p>
      </div>
      {session.questions.length === 0 && (
        <p className="text-sm text-muted-foreground">
          The questions could not be made. Say how well you know it instead.
        </p>
      )}
      {question && (
        <fieldset key={question.id} className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium">
            <Markdown>{question.statement}</Markdown>
          </legend>
          {[...question.choices, "I don't know"].map((choice, index) => {
            const value = index === question.choices.length ? -1 : index;
            return (
              <label
                key={index}
                className="flex cursor-pointer items-start gap-2 rounded-md border px-3 py-2 text-sm has-[:checked]:border-primary"
              >
                <input
                  type="radio"
                  name={question.id}
                  checked={chosen[question.id] === value}
                  onChange={() =>
                    setChosen((current) => ({
                      ...current,
                      [question.id]: value,
                    }))
                  }
                  className="mt-1"
                />
                <Markdown>{choice}</Markdown>
              </label>
            );
          })}
        </fieldset>
      )}
      {question && (
        <div className="flex items-center gap-3">
          <Button
            className="self-start"
            disabled={pending || chosen[question.id] === undefined}
            onClick={() => (last ? send(null) : setAt(at + 1))}
          >
            {pending && <Loader2Icon className="animate-spin" />}
            {last ? "Continue" : "Next question"}
          </Button>
          {session.questions.length > 1 && (
            <span className="text-sm text-muted-foreground">
              Question {at + 1} of {session.questions.length}
            </span>
          )}
        </div>
      )}
      <div className="flex flex-col gap-2 border-t pt-4">
        <p className="text-sm text-muted-foreground">Or just say:</p>
        <div className="flex flex-wrap gap-2">
          {RATINGS.map(({ value, label }) => (
            <Button
              key={value}
              variant="outline"
              disabled={pending}
              onClick={() => send(value)}
            >
              {label}
            </Button>
          ))}
        </div>
      </div>
      {message && (
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
      )}
    </div>
  );
}

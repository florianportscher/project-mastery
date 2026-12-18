"use client";

import { Loader2Icon } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Markdown } from "@/components/markdown";
import { PageFrame } from "@/components/page-frame";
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
    <PageFrame
      title="Before the chapter"
      description="These only shape the chapter. There is no wrong answer."
    >
      {session.questions.length === 0 && (
        <p className="text-sm text-muted-foreground">
          The questions could not be made. Say how well you know it instead.
        </p>
      )}
      {question && (
        <fieldset key={question.id} className="flex min-w-0 flex-col gap-3">
          <legend className="mb-3 text-sm font-medium">
            <Markdown>{question.statement}</Markdown>
          </legend>
          <RadioGroup
            aria-label="Your answer"
            value={
              chosen[question.id] === undefined
                ? ""
                : String(chosen[question.id])
            }
            onValueChange={(value) =>
              setChosen((current) => ({
                ...current,
                [question.id]: Number(value),
              }))
            }
          >
            {[...question.choices, "I don't know"].map((choice, index) => {
              const value = index === question.choices.length ? -1 : index;
              const id = `${question.id}-${value}`;
              return (
                <Label
                  key={id}
                  htmlFor={id}
                  className="cursor-pointer items-start rounded-lg border px-3 py-2.5 leading-normal font-normal has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-primary/5"
                >
                  <RadioGroupItem
                    id={id}
                    value={String(value)}
                    className="mt-0.5"
                  />
                  <span className="min-w-0 flex-1">
                    <Markdown>{choice}</Markdown>
                  </span>
                </Label>
              );
            })}
          </RadioGroup>
        </fieldset>
      )}
      {question && (
        <div className="flex items-center gap-3">
          <Button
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
    </PageFrame>
  );
}

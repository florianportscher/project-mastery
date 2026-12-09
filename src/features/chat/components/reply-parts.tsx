"use client";

import { Markdown } from "@/components/markdown";
import { chatMarkdownComponents } from "@/features/chat/components/citation-link";
import {
  QuestionCard,
  type QuestionAnswering,
} from "@/features/chat/components/question-card";
import { StepCard } from "@/features/chat/components/step-card";
import { ReadingCard } from "@/features/chat/components/reading-card";
import { replySegments } from "@/features/chat/domain/reply-steps";
import type { ChatUIMessage } from "@/features/chat/types";
import type { ProblemFlag } from "@/features/study";

/**
 * An AI reply's text and tool calls in the order they came: text as
 * Markdown, a question it asked as a Question card, a reading it opened as
 * a reading card, and, with `showSteps`, each other tool call as a step
 * card.
 */
export function ReplyParts({
  parts,
  streaming,
  inProgress,
  arrived,
  showSteps,
  problemFlags,
  answering,
}: {
  parts: ChatUIMessage["parts"];
  streaming: boolean;
  /** Whether the reply is still being made, so its open calls are running. */
  inProgress: boolean;
  /**
   * Whether the reply arrived while the Chat is open, not with the stored
   * Chat: its reading card then opens the pane on its own.
   */
  arrived: boolean;
  /** Whether the step cards show, outside production only. */
  showSteps: boolean;
  /** The stored flags of the generated Problems posed, by Problem id. */
  problemFlags: Record<string, ProblemFlag>;
  answering: QuestionAnswering;
}) {
  const segments = replySegments(parts, { inProgress });
  // A card that arrives while the Chat is open fades in, like the text.
  const fadeIn = arrived
    ? "animate-in fade-in-0 duration-500 ease-out motion-reduce:animate-none"
    : undefined;
  return segments.map((segment, i) => {
    switch (segment.kind) {
      case "text":
        // Every run of text animates while the reply streams, not only the
        // last: an `ask` call's lead-in arrives with a step already behind
        // it. Streamdown fades only text it has not shown before.
        return (
          <Markdown
            key={i}
            streaming={streaming}
            components={chatMarkdownComponents}
          >
            {segment.text}
          </Markdown>
        );
      case "question":
        return (
          <div key={segment.question.id} className={fadeIn}>
            <QuestionCard
              question={segment.question}
              problemFlags={problemFlags}
              answering={answering}
            />
          </div>
        );
      case "reading":
        return (
          <div key={segment.reading.id} className={fadeIn}>
            <ReadingCard reading={segment.reading} autoOpen={arrived} />
          </div>
        );
      case "step":
        return showSteps ? (
          <div key={segment.step.id} className={fadeIn}>
            <StepCard step={segment.step} />
          </div>
        ) : null;
    }
  });
}

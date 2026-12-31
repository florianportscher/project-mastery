"use client";

import { ChevronDownIcon, ChevronUpIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Failure } from "@/features/tutoring/components/failure";
import { MessageForm, Messages } from "@/features/tutoring/components/messages";
import { PlacedText, usePlaces } from "@/features/tutoring/components/places";
import { useAction } from "@/features/tutoring/hooks/use-action";
import { askTutor, retryQuestion } from "@/features/tutoring/server/actions";
import type { TopicState } from "@/features/tutoring/types";
import { cn } from "@/lib/utils";

/**
 * Where the Student asks the tutor anything about a topic: beside the page
 * when there is room, otherwise under it, so that what they read stays in
 * view.
 */
export function AskTutor({
  courseId,
  topicId,
  questions: { working, chat },
  documents,
  countsAsHelp,
}: {
  courseId: string;
  topicId: string;
  questions: TopicState["questions"];
  documents: TopicState["documents"];
  /** Whether a question now makes the open task one solved with help. */
  countsAsHelp: boolean;
}) {
  // Only matters where the conversation stands under the page.
  const [isOpen, setIsOpen] = useState(false);
  const { run, pending, error } = useAction();
  const { openPlace, viewer } = usePlaces(documents);
  const busy = working || pending;
  const topic = { courseId, topicId };

  return (
    <aside
      aria-label="Ask your tutor"
      className="flex max-h-[65%] shrink-0 flex-col gap-3 border-t bg-background px-4 py-3 xl:max-h-none xl:w-96 xl:border-t-0 xl:border-l xl:py-6"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-medium">Ask your tutor</h2>
        {chat.length > 0 && (
          <Button
            variant="ghost"
            size="sm"
            className="xl:hidden"
            aria-expanded={isOpen}
            onClick={() => setIsOpen(!isOpen)}
          >
            {isOpen ? "Hide answers" : "Show answers"}
            {isOpen ? <ChevronDownIcon /> : <ChevronUpIcon />}
          </Button>
        )}
      </div>
      <div
        className={cn(
          "min-h-0 flex-1 flex-col gap-4 overflow-y-auto xl:flex",
          isOpen ? "flex" : "hidden",
        )}
      >
        {chat.length === 0 && !busy && (
          <p className="text-sm text-muted-foreground">
            A word, a step, an exercise you are stuck at: ask anything. Your
            tutor knows your material and this page.
          </p>
        )}
        <Messages
          chat={chat}
          busy={busy}
          onRetry={() => run(() => retryQuestion(topic))}
          tutorText={(text) => (
            <PlacedText openPlace={openPlace}>{text}</PlacedText>
          )}
        />
      </div>
      {countsAsHelp && (
        <p className="text-xs text-muted-foreground">
          If you ask before your task is solved, it counts as solved with help
          and doesn&apos;t finish the topic.
        </p>
      )}
      <MessageForm
        courseId={courseId}
        label="Your question"
        isShort
        busy={busy}
        onSend={(text, sent) =>
          run(
            () => askTutor({ ...topic, text }),
            () => {
              sent();
              setIsOpen(true);
            },
          )
        }
      />
      <Failure message={error} />
      {viewer}
    </aside>
  );
}

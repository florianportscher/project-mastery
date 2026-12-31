"use client";

import { Failure } from "@/features/tutoring/components/failure";
import { MessageForm, Messages } from "@/features/tutoring/components/messages";
import { useAction } from "@/features/tutoring/hooks/use-action";
import { retryReply, sendMessage } from "@/features/tutoring/server/actions";
import type { Conversation } from "@/features/tutoring/types";

/** The conversation in which the Student plans their Course. */
export function Briefing({
  courseId,
  briefing: { working, chat },
}: {
  courseId: string;
  briefing: Conversation;
}) {
  const { run, pending, error } = useAction();
  const busy = working || pending;
  return (
    <section aria-label="Planning" className="flex flex-col gap-4">
      <Messages
        chat={chat}
        busy={busy}
        onRetry={() => run(() => retryReply({ courseId }))}
      />
      <MessageForm
        courseId={courseId}
        label="Your answer"
        busy={busy}
        onSend={(text, sent) =>
          run(() => sendMessage({ courseId, text }), sent)
        }
      />
      <Failure message={error} />
    </section>
  );
}

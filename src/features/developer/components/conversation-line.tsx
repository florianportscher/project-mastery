import Link from "next/link";
import type { ReactNode } from "react";
import { exactCostText } from "@/features/developer/domain/costs";
import {
  toolsText,
  workedText,
} from "@/features/developer/domain/conversation";
import type { CallRecord } from "@/features/developer/types";
import { conversationPath } from "@/lib/developer-paths";
import { counted } from "@/lib/run-story";

/** Some calls of one conversation in a list: what it was about, time, price. */
export function ConversationLine({
  first,
  calls,
  tools,
  isReused = false,
  children,
}: {
  /** The call its conversation began with. */
  first: string;
  calls: CallRecord[];
  tools: string[];
  /** Whether an earlier run paid for it. */
  isReused?: boolean;
  children: ReactNode;
}) {
  const failed = calls.filter(({ failure }) => failure !== null);
  const isFailed = failed.length === calls.length;
  const price = `${calls.some(({ estimated }) => estimated) ? "about " : ""}${exactCostText(calls.reduce((sum, { costUsd }) => sum + costUsd, 0))}`;
  return (
    <Link
      href={conversationPath(first, calls[0]?.id)}
      className="flex min-w-0 flex-col gap-x-4 gap-y-1 px-3 py-2 text-sm transition-colors hover:bg-muted/40 sm:flex-row"
    >
      <div className="flex min-w-0 flex-1 flex-col gap-1 break-words">
        {children}
        {failed.length > 0 && (
          <span className={isFailed ? "text-destructive" : "text-xs"}>
            {isFailed
              ? failed.at(-1)!.failure
              : `${counted(failed.length, "call")} failed on the way`}
          </span>
        )}
      </div>
      <span className="shrink-0 text-muted-foreground tabular-nums sm:w-44 sm:text-right">
        {isReused ? (
          "used again"
        ) : (
          <>
            {counted(calls.length, "call")} · {workedText(calls)} ·{" "}
            <span className="text-foreground">{price}</span>
            {tools.length > 0 && (
              <span className="block text-xs">{toolsText(tools)}</span>
            )}
          </>
        )}
      </span>
    </Link>
  );
}

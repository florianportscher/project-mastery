import type { ReactNode } from "react";
import {
  costLine,
  exactCostText,
  gatewayCostText,
} from "@/features/developer/domain/costs";
import { workedText } from "@/features/developer/domain/conversation";
import type { CallRecord } from "@/features/developer/types";
import { counted } from "@/lib/run-story";

const number = new Intl.NumberFormat("en");

/** Each value once, for calls that were made under different settings. */
const each = (calls: readonly CallRecord[], of: (call: CallRecord) => string) =>
  [...new Set(calls.map(of))].join(", then ");

/** What some calls were made with, and what they took and cost together. */
export function CallFacts({ calls }: { calls: CallRecord[] }) {
  const total = costLine("all", calls);
  const facts: Array<[string, ReactNode]> = [
    ["Calls", counted(calls.length, "call")],
    ["Took, with its tools", workedText(calls)],
    [
      "Our cost",
      `${exactCostText(total.costUsd)}${calls.some(({ estimated }) => estimated) ? ", from estimated tokens" : ""}`,
    ],
    ["Gateway's cost", gatewayCostText(total)],
    [
      "Tokens in",
      `${number.format(total.inputTokens)}, ${number.format(total.cachedInputTokens)} of them cached`,
    ],
    [
      "Tokens out",
      `${number.format(total.outputTokens)}, ${number.format(total.reasoningTokens)} of them reasoning`,
    ],
    ["Model", each(calls, ({ modelId }) => modelId)],
    ["Effort", each(calls, ({ effort }) => effort ?? "not set")],
    [
      "Prompt version",
      each(calls, ({ promptVersion }) => promptVersion ?? "none"),
    ],
    [
      "App version",
      each(calls, ({ appCommit }) => appCommit?.slice(0, 7) ?? "local"),
    ],
  ];
  return (
    <dl
      aria-label="Facts"
      className="grid grid-cols-2 gap-x-6 gap-y-3 rounded-xl border bg-card p-4 text-sm sm:grid-cols-3 lg:grid-cols-5"
    >
      {facts.map(([name, value]) => (
        <div key={name} className="flex min-w-0 flex-col">
          <dt className="text-xs text-muted-foreground">{name}</dt>
          <dd className="break-words tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** One call in a line; `before` is the one whose messages it was sent again. */
export function callLine(call: CallRecord, before?: CallRecord): string {
  const added = before && call.inputTokens - before.inputTokens;
  const tokens = [
    ...(added && added > 0 ? [`${number.format(added)} new`] : []),
    `${number.format(call.inputTokens)} in`,
    call.cachedInputTokens > 0
      ? `${number.format(call.cachedInputTokens)} cached`
      : "none cached",
  ].join(", ");
  return [
    workedText([call]),
    tokens,
    `${number.format(call.outputTokens)} out, ${number.format(call.reasoningTokens)} of them reasoning`,
    `${call.estimated ? "about " : ""}${exactCostText(call.costUsd)}`,
    `ended with ${call.finishReason ?? "nothing"}`,
  ].join(" · ");
}

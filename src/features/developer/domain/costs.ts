import type { CallRecord } from "@/features/developer/types";

/** What a group of calls cost, by our prices and by the Gateway's. */
export type CostLine = {
  label: string;
  calls: number;
  failed: number;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  costUsd: number;
  /** Over the calls the Gateway gave a cost for, or null when there is none. */
  gateway: {
    calls: number;
    costUsd: number;
    /** Our cost of the same calls, so the two can be compared. */
    oursUsd: number;
  } | null;
};

export function costLine(
  label: string,
  calls: readonly CallRecord[],
): CostLine {
  const sum = (of: (call: CallRecord) => number, from = calls) =>
    from.reduce((total, call) => total + of(call), 0);
  const reported = calls.filter((call) => call.gatewayCostUsd !== null);
  return {
    label,
    calls: calls.length,
    failed: calls.filter((call) => call.failure !== null).length,
    inputTokens: sum((call) => call.inputTokens),
    cachedInputTokens: sum((call) => call.cachedInputTokens),
    outputTokens: sum((call) => call.outputTokens),
    reasoningTokens: sum((call) => call.reasoningTokens),
    costUsd: sum((call) => call.costUsd),
    gateway:
      reported.length === 0
        ? null
        : {
            calls: reported.length,
            costUsd: sum((call) => call.gatewayCostUsd ?? 0, reported),
            oursUsd: sum((call) => call.costUsd, reported),
          },
  };
}

/** One line per label, the most expensive first, then all when several. */
export function costLines(
  calls: readonly CallRecord[],
  labelOf: (call: CallRecord) => string,
): CostLine[] {
  const lines = [...Map.groupBy(calls, labelOf)]
    .map(([label, group]) => costLine(label, group))
    .toSorted((a, b) => b.costUsd - a.costUsd);
  return lines.length > 1 ? [...lines, costLine("All calls", calls)] : lines;
}

/** "$0.0123": four decimals, more for a cost that would show as nothing. */
export function exactCostText(costUsd: number): string {
  if (costUsd === 0) return "$0";
  return `$${costUsd.toFixed(costUsd < 0.001 ? 6 : 4)}`;
}

/** The Gateway's cost, and how far ours is off for the same calls. */
export function gatewayCostText({ calls, gateway }: CostLine): string {
  if (!gateway) return "not reported";
  const some =
    gateway.calls < calls ? ` for ${gateway.calls} of ${calls} calls` : "";
  return `${exactCostText(gateway.costUsd)}${some} (${differenceText(gateway)})`;
}

function differenceText({
  costUsd,
  oursUsd,
}: NonNullable<CostLine["gateway"]>): string {
  if (costUsd === 0) return oursUsd === 0 ? "same as ours" : "ours is higher";
  const percent = Math.round((oursUsd / costUsd - 1) * 100);
  if (percent === 0) return "same as ours";
  return `ours is ${Math.abs(percent)}% ${percent > 0 ? "higher" : "lower"}`;
}

import type { KcState, Level } from "@/features/plan/domain/levels";
import { daysBetween } from "@/lib/time-zone";

const NAMES: Record<Level, string> = {
  new: "New",
  with_help: "With help",
  alone: "Alone",
  kept: "Kept",
};

/**
 * What the plan and the Course map say of a KC's level: its name, and for
 * Alone and Kept when it comes back ("Alone, back tomorrow"). `today` is the
 * Student's local day.
 */
export function levelLine(state: KcState, today: string): string {
  const name = NAMES[state.level];
  if (!state.due) return name;
  const days = daysBetween(today, state.due);
  if (days <= 0) return `${name}, due now`;
  if (days === 1) return `${name}, back tomorrow`;
  return `${name}, back in ${days} days`;
}

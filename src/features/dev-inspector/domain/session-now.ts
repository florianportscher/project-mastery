import type { NextStep, SessionFacts } from "@/features/session/server";
import { stateOf } from "@/features/plan";

/** What an open session is at now, and what it is calculated from. */
export type SessionNow = {
  /** The next step in words. */
  step: string;
  kcs: Array<{
    name: string;
    /** Null when the Brief leaves the KC out of the plan. */
    priority: number | null;
    level: string;
    due: string | null;
    followUp: string | null;
  }>;
};

function stepText({ step }: NextStep): string {
  switch (step.kind) {
    case "quick":
      return `Quick questions (${step.taskIds.length})`;
    case "task":
      return `A task${step.passage ? ", with a look back at its chapter" : ""}`;
    case "chapter":
      return "The chapter";
    case "preparing":
      return `Preparing ${step.what === "tasks" ? "tasks" : step.what === "quick" ? "quick questions" : "the chapter"}`;
    case "failed":
      return "The preparation failed: the page offers Try again";
    case "end":
      return "The end of the session";
  }
}

/** The KCs the next step is about. */
function stepKcs(facts: SessionFacts, { step, needs }: NextStep): string[] {
  switch (step.kind) {
    case "quick":
      return facts.quick
        .filter((q) => step.taskIds.includes(q.id))
        .flatMap((q) => q.kcIds);
    case "task":
      return facts.tasks.find((t) => t.id === step.taskId)?.kcIds.slice() ?? [];
    case "chapter":
      return facts.chapter?.kcIds.slice() ?? [];
    case "end":
      return [];
    case "preparing":
    case "failed": {
      const need = needs[0];
      if (!need) return [];
      if (need.kind === "tasks") return need.groups.flat();
      if (need.kind === "chapter") return need.kcIds;
      if (need.kind === "quick") return need.next;
      return facts.tasks.find((t) => t.id === need.taskId)?.kcIds.slice() ?? [];
    }
  }
}

/** The next step of an open session, with each of its KCs' state. */
export function sessionNow(facts: SessionFacts, next: NextStep): SessionNow {
  const { course } = facts;
  const names = new Map(course.kcs.map((kc) => [kc.id, kc.name]));
  const priorities = new Map(course.entries.map((e) => [e.kcId, e.priority]));
  return {
    step: stepText(next),
    kcs: [...new Set(stepKcs(facts, next))].map((id) => {
      const state = stateOf(course.states, id);
      return {
        name: names.get(id) ?? id.slice(0, 8),
        priority: priorities.get(id) ?? null,
        level: state.level,
        due: state.due,
        followUp: state.followUp,
      };
    }),
  };
}

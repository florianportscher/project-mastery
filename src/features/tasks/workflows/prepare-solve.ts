import "server-only";
import { loadCourseLanguage } from "@/features/ingestion/server";
import { checkEachAnswer } from "@/features/knowledge-map/server";
import { solveSchema, solveSettings } from "@/features/tasks/ai/solve";
import { mathRunner } from "@/features/tasks/server/math-runner";
import { resolveAnswers } from "@/features/tasks/server/program-answers";
import {
  call,
  callScope,
  loadHolder,
  type Holder,
} from "@/features/tasks/workflows/prepare-holder";
import type { Draft } from "@/features/tasks/workflows/prepare-steps";
import {
  meteredStream,
  RATE_LIMITED_STEP_RETRIES,
} from "@/features/usage/server";
import { paceCall } from "@/lib/ai/pacing";
import { createAdminClient } from "@/lib/supabase/admin";

/** Calls a Student doesn't wait for leave this many of each minute free. */
const LEFT_FREE = 2;

/** Whether an independent solution reached the draft's final answers. */
export type Compared = { agreed: true } | { agreed: false; problem: string };

/**
 * Solves a draft with `solve`, which sees only its statement, and compares
 * the two final answers with the answer check. A value missing or
 * different, something the statement lacks (a sketch included), a failed
 * program or a failed call is a disagreement; a value code can't compare is
 * not.
 */
export async function solveDraft(
  holder: Holder,
  draft: Extract<Draft, { ok: true }>,
): Promise<Compared> {
  "use step";
  const supabase = createAdminClient();
  const session = await loadHolder(supabase, holder);
  const language = await loadCourseLanguage(supabase, session.courseId);
  const keys = draft.finalAnswers;

  await paceCall(LEFT_FREE);
  const answer = await call("solve", () =>
    meteredStream(supabase, callScope(session, "solve"), {
      ...solveSettings({
        language: language.name,
        statement: draft.statement,
        pictures: draft.pictureDescriptions,
        labels: keys.map((key) => key.label),
      }),
      maxRetries: 0,
    }).then(async (result) => result && solveSchema.parse(await result.output)),
  );
  if (!answer) {
    return {
      agreed: false,
      problem: "An independent solution could not be made.",
    };
  }
  const missing = answer.missing.map((m) => m.trim()).filter(Boolean);
  if (missing.length > 0) {
    return {
      agreed: false,
      problem: `An independent solution found the statement lacks: ${missing.join("; ")}. Give it in words or symbols (you cannot draw a sketch), or drop what refers to it.`,
    };
  }
  if (keys.length === 0) return { agreed: true };
  const solved = await resolveAnswers(
    mathRunner,
    answer.program,
    answer.finalAnswers,
    [],
  );
  if (!solved.ok) {
    return {
      agreed: false,
      problem: `An independent solution could not be computed: ${solved.error}`,
    };
  }
  const checks = checkEachAnswer(keys, solved.keys);
  const differing = keys.flatMap((key, i) => {
    if (checks[i] === "match" || checks[i] === "unchecked") return [];
    const other = solved.keys.find((k) => k.label === key.label);
    return [
      `${key.label}: ${key.value} here, ${other?.value ?? "nothing"} there`,
    ];
  });
  if (differing.length === 0) return { agreed: true };
  return {
    agreed: false,
    problem: `An independent solution reached other final answers (${differing.join("; ")}). Work the task out again with care, and make sure the statement gives everything needed for one clear result.`,
  };
}
solveDraft.maxRetries = RATE_LIMITED_STEP_RETRIES;

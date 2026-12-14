import "server-only";
import type { AnswerKey } from "@/features/knowledge-map/server";
import {
  fillPlaceholders,
  type PlaceholderValue,
} from "@/features/tasks/domain/placeholders";
import type { MathRunner } from "@/features/tasks/server/math-runner";

/** A final answer as `tasks` and `solve` write it. */
export type WrittenAnswer = {
  label: string;
  /** A program variable with a program, else a mathjs expression. */
  value: string;
  unit: string | null;
  anyOrder?: boolean;
};

type Resolved =
  | {
      ok: true;
      keys: AnswerKey[];
      /** The texts with every placeholder filled in from the program. */
      texts: string[];
    }
  | { ok: false; error: string };

/**
 * The final answers as answer keys, and `texts` with their placeholders
 * filled in (ADR 0021): with a program, the math runner computes every
 * number and the keys are its values, never the model's; without one, the
 * written values are the keys and no placeholder may be left. The numbers
 * in the texts use the Course language's decimal mark.
 */
export async function resolveAnswers(
  runner: MathRunner,
  program: string | null,
  answers: readonly WrittenAnswer[],
  texts: readonly string[],
  decimal: "." | "," = ".",
): Promise<Resolved> {
  if (!program?.trim()) {
    if (texts.some((text) => text.includes("{{"))) {
      return {
        ok: false,
        error:
          "It has {{placeholders}} but no program: write the program that computes them.",
      };
    }
    return {
      ok: true,
      keys: answers.map((answer) => ({
        label: answer.label,
        value: answer.unit ? `${answer.value} ${answer.unit}` : answer.value,
        anyOrder: answer.anyOrder ?? false,
      })),
      texts: [...texts],
    };
  }
  const run = await runner.run(
    program,
    answers.map((answer) => ({ variable: answer.value, unit: answer.unit })),
  );
  if (!run.ok) return { ok: false, error: `The program failed: ${run.error}` };
  const values: Record<string, PlaceholderValue> = run.values;
  const filled: string[] = [];
  for (const text of texts) {
    const result = fillPlaceholders(text, values, decimal);
    if (!result.ok) return result;
    filled.push(result.text);
  }
  return {
    ok: true,
    keys: answers.map((answer, index) => ({
      label: answer.label,
      value: run.answers[index]!.text,
      anyOrder: answer.anyOrder ?? false,
    })),
    texts: filled,
  };
}

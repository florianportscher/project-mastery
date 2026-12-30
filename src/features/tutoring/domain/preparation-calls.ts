import { z } from "zod";
import { sentColumns, type RecordedCall } from "@/lib/ai/recorded-call";

/** Reads back what the calls of a preparation were sent and answered. */

const titled = z.object({ title: z.string() });
export const listSchema = z.object({
  sections: z.array(titled.extend({ kind: z.string() })),
  tasks: z.array(titled),
  facts: z.array(z.string()),
});
export const partSchema = z.object({
  topics: z.array(
    titled.extend({ question: z.string(), sections: z.array(z.string()) }),
  ),
});
export const joinSchema = z.object({
  order: z.array(
    titled.extend({ keys: z.array(z.string()), weight: z.string() }),
  ),
});
export const tasksSchema = z.object({
  questions: z.array(
    z.object({ id: z.string(), main: z.string(), also: z.array(z.string()) }),
  ),
});
export const gapsSchema = z.object({
  places: z.array(z.object({ entry: z.string(), topics: z.array(z.string()) })),
  topics: z.array(titled.extend({ entries: z.array(z.string()) })),
});

/** The calls of a task whose answer could be used, with that answer. */
export const answered = <T>(
  calls: readonly RecordedCall[],
  task: string,
  schema: z.ZodType<T>,
) =>
  calls
    .filter((call) => call.task === task)
    .flatMap((call) => {
      const { data } = schema.safeParse(call.answer);
      return data ? [{ call, answer: data }] : [];
    });

/** Which Material and pages a call that lists contents was sent. */
export function pagesSent({ sent }: RecordedCall) {
  const pages = [...sent.matchAll(/^\[p\. (\d+)(?:-(\d+))?, /gm)];
  return {
    document: sent.match(/^Document: (.*)$/m)?.[1] ?? "?",
    from: Math.min(...pages.map(([, from]) => Number(from))),
    to: Math.max(...pages.map(([, from, to]) => Number(to ?? from))),
  };
}

/** The first line of each section and task in a prompt (`entryText`). */
export function entriesSent(
  { sent }: RecordedCall,
  materials: readonly string[],
) {
  return [
    ...sent.matchAll(
      /^([ST]\d+) (.*) p\. (\d+)(?:-(\d+))?, (?:lecture|solution|information|exercise|exam)[,)]/gm,
    ),
  ].map(([, id = "", head = "", from, to]) => {
    const material =
      materials.find((name) => head.endsWith(` (${name}`)) ??
      head.slice(head.lastIndexOf(" (") + 2);
    return {
      id,
      title: head.slice(0, -material.length - 2),
      material,
      from: Number(from),
      to: Number(to ?? from),
    };
  });
}

/** The lines `<key> | <title> | <question or ability> | …` of a prompt. */
export const topicLines = ({ sent }: RecordedCall) =>
  [...sent.matchAll(/^([a-z]+\d+) \| (.*)$/gm)].map(
    ([, key = "", line = ""]) => {
      const [title = "", text = ""] = sentColumns(line);
      return { key, title, text, line };
    },
  );

/**
 * What the ids in a call stand for, such as S12 for a section's title, taken
 * from what the call was sent.
 */
export function namesSent(call: RecordedCall): Record<string, string> {
  const questions = [
    ...call.sent.matchAll(
      /^(T\d+(?:\.\d+)?) (?:.*?\((?:points: |now |in: |[^()]*, in: )[^)]*\)|.*?): (.+)$/gm,
    ),
  ].map(([, id = "", asks = ""]) => [id, asks] as const);
  const topics = [...call.sent.matchAll(/^## (t\d+) (.+)$/gm)].map(
    ([, id = "", title = ""]) => [id, title] as const,
  );
  return Object.fromEntries([
    ...questions,
    ...topics,
    ...topicLines(call).map(({ key, title }) => [key, title] as const),
    ...entriesSent(call, []).map(({ id, title }) => [id, title] as const),
  ]);
}

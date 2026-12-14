import type { BriefContext } from "@/features/brief/domain/intake";

/**
 * Short names for what the AI points at: Materials as M1, M2, found exams
 * as E1 and Topics as T1, in the order the instructions list them. The
 * model never sees an id, since it writes long ones wrong; the tools take
 * only these, and the code maps them back.
 */
export type References = {
  materials: Map<string, string>;
  exams: Map<string, string>;
  topics: Map<string, string>;
};

const numbered = (prefix: string, ids: string[]) =>
  new Map(ids.map((id, i) => [id, `${prefix}${i + 1}`] as const));

/** The references of `context`, id to reference. Exams only once the map is built. */
export function referencesOf(context: BriefContext): References {
  return {
    materials: numbered(
      "M",
      context.materials.map(({ id }) => id),
    ),
    exams: numbered(
      "E",
      context.mapBuilt ? context.foundExams.map(({ id }) => id) : [],
    ),
    topics: numbered(
      "T",
      context.topics.map(({ id }) => id),
    ),
  };
}

/** The ids behind the given references, and the references that name nothing. */
export function resolveReferences(
  names: Map<string, string>,
  given: readonly string[],
): { ids: string[]; unknown: string[] } {
  const byRef = new Map([...names].map(([id, ref]) => [ref, id]));
  const ids: string[] = [];
  const unknown: string[] = [];
  for (const raw of given) {
    const id = byRef.get(raw.trim().toUpperCase());
    if (id === undefined) unknown.push(raw);
    else ids.push(id);
  }
  return { ids, unknown };
}

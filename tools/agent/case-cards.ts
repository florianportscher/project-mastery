import type { UiMessage, UiPart } from "./case-chat";
import { short, type Snapshot } from "./inspect";

/**
 * What `case cards` prints of an archived Chat: each Question as the Student
 * saw it and the slides behind it, for an agent that answers blind. It never
 * reads a Student's answer, a grade, a note, a KC name or the tutor context.
 * Pure.
 */

export type Chunk = { id: string; markdown: string };
type CardSnapshot = Pick<Snapshot, "materials" | "chunks" | "kcs">;

type AskedPart = {
  form?: string;
  kcId?: string;
  prompt?: string;
  options?: string[] | null;
};

const LINK = /materials\/([0-9a-f-]{36})\?pages=(\d+)(?:-(\d+))?/gi;

const hhmm = (time: string) => new Date(time).toISOString().slice(11, 16);

/** The chunks a Question rests on: its parts' KCs' sources and the pages its lead-in links. */
function sourceIds(
  kcIds: string[],
  lead: string,
  snapshot: CardSnapshot,
): string[] {
  const ids = new Set(
    snapshot.kcs.filter((k) => kcIds.includes(k.id)).flatMap((k) => k.sources),
  );
  for (const [, material, from, to] of lead.matchAll(LINK)) {
    const [a, b] = [Number(from), Number(to ?? from)];
    for (const c of snapshot.chunks)
      if (c.materialId === material && c.pageFrom <= b && c.pageTo >= a)
        ids.add(c.id);
  }
  return snapshot.chunks.filter((c) => ids.has(c.id)).map((c) => c.id);
}

/** The Questions of a Chat, in order, each with its slides. */
export function cards(
  messages: UiMessage[],
  snapshot: CardSnapshot,
  chunks: Chunk[],
): string[] {
  const markdown = new Map(chunks.map((c) => [c.id, c.markdown]));
  const chunkOf = new Map(snapshot.chunks.map((c) => [c.id, c]));
  const material = new Map(snapshot.materials.map((m) => [m.id, m.name]));
  const lines: string[] = [];
  let number = 0;
  for (const message of messages) {
    const parts = message.parts ?? [];
    parts.forEach((part: UiPart, at) => {
      if (
        part.type !== "tool-ask" ||
        message.role === "user" ||
        part.state === "output-error"
      )
        return;
      const input = (part.input ?? {}) as Record<string, unknown>;
      const asked = Array.isArray(input.parts)
        ? (input.parts as AskedPart[])
        : [];
      const before = parts
        .slice(0, at)
        .filter((p) => p.type === "text" && p.text)
        .map((p) => p.text!)
        .join("\n");
      const lead = typeof input.leadIn === "string" ? input.leadIn : before;
      const kcIds = [
        ...asked.map((p) => p.kcId ?? ""),
        ...(Array.isArray(input.kcIds) ? (input.kcIds as string[]) : []),
      ];
      number++;
      lines.push(
        `== Question ${number} · ${hhmm(message.created_at)} ==`,
        "",
        ...(lead ? [lead, ""] : []),
        ...(typeof input.prompt === "string" ? [input.prompt, ""] : []),
      );
      asked.forEach((p, i) => {
        lines.push(`Part ${i + 1} (${p.form ?? "?"}): ${p.prompt ?? ""}`);
        if (p.options?.length)
          lines.push(`  options: ${p.options.join(" | ")}`);
      });
      lines.push("", "Sources", "");
      const ids = sourceIds(kcIds, lead, snapshot);
      if (ids.length === 0) lines.push("(none)", "");
      for (const id of ids) {
        const c = chunkOf.get(id)!;
        lines.push(
          `--- ${material.get(c.materialId) ?? "Material"}, pages ${c.pageFrom}-${c.pageTo}, chunk ${short(id)}`,
          markdown.get(id) ?? "(Markdown not available)",
          "",
        );
      }
    });
  }
  return lines;
}

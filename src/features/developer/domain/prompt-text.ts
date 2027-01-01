import { title } from "@/features/developer/domain/event-text";
import { isHeading, sentColumns } from "@/lib/ai/recorded-call";

/** A part of a prompt under one of the headings it sets in capitals. */
type PromptBlock = { title: string | null; text: string };

/** A prompt in its parts: our prompts set their headings in capitals. */
export function promptBlocks(sent: string): PromptBlock[] {
  const blocks: Array<{ title: string | null; lines: string[] }> = [
    { title: null, lines: [] },
  ];
  let before = "";
  for (const line of sent.split("\n")) {
    const isTitle = isHeading(line, before);
    before = line;
    if (isTitle) blocks.push({ title: line, lines: [] });
    else blocks.at(-1)!.lines.push(line);
  }
  return blocks
    .map(({ title, lines }) => ({ title, text: lines.join("\n").trim() }))
    .filter(({ title, text }) => title !== null || text !== "");
}

/** The first line of a section or task, such as "S12 Mean (Script p. 3, lecture)". */
const ENTRY = /^[ST]\d+ .+\)$/;

const isListItem = (line: string) => /^\s*([-*]|\d+\.) /.test(line);

/**
 * Text written for a model as Markdown that a person reads: every line keeps
 * its place, and lines of the form `a3 | title | question` become a table.
 */
export function readable(text: string): string {
  const lines = text.split("\n");
  const out: string[] = [];
  for (let at = 0; at < lines.length; at++) {
    const line = lines[at]!;
    const width = sentColumns(line).length;
    if (width >= 3 && !line.startsWith("|")) {
      const rows = [line];
      while (sentColumns(lines[at + 1] ?? "").length === width) {
        rows.push(lines[++at]!);
      }
      if (rows.length > 1) {
        const row = (values: string[]) =>
          `| ${values.map((value) => value.replaceAll("|", "\\|")).join(" | ")} |`;
        const columns = Array.from({ length: width }, () => "");
        out.push("", row(columns), row(columns.map(() => "---")));
        out.push(...rows.map((each) => row(sentColumns(each))), "");
        continue;
      }
    }
    const page = line.match(/^\[(p\. .+)\]$/);
    // Without the empty line, it would go on inside the list item.
    if (
      isListItem(lines[at - 1] ?? "") &&
      line.trim() !== "" &&
      !isListItem(line) &&
      !line.startsWith(" ")
    ) {
      out.push("");
    }
    // Two spaces keep the line break.
    const part = line.match(/^={3,}\s*(.+?)\s*={3,}$/);
    if (page) out.push(`**${page[1]}**  `);
    // How our prompts let a model name the parts of its answer.
    else if (part) out.push("", `**${title(part[1]!)}**  `);
    else if (ENTRY.test(line)) out.push(`**${line}**  `);
    else out.push(line.trim() ? `${line}  ` : "");
  }
  return out.join("\n").trim();
}

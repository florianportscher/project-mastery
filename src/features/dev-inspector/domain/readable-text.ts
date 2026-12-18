/**
 * Model and Student texts made ready for the Markdown renderer, so what a
 * page can't follow or would garble still reads right.
 */
export function readableText(text: string, typed = false): string {
  const readable = text
    // Page and picture references: their Materials are not at hand here.
    .replace(/!\[([^\]]*)\]\([\w-]+#(\d+)\/\d+\)/g, "*(Picture on p. $2: $1)*")
    .replace(/\[([^\]]*)\]\((M\d+#\d+)\)/g, "$1 · $2")
    .replace(/\[([^\]]*)\]\([\w-]+#\d+\)/g, "$1")
    // A draft's {{placeholders}}, which a formula would swallow.
    .replace(
      /\{\{(\w+)\}\}/g,
      (_, name: string) => `\\{\\{${name.replaceAll("_", "\\_")}\\}\\}`,
    );
  // What a Student typed keeps its line breaks.
  return typed ? readable.replace(/(\S)\n(?=\S)/g, "$1  \n") : readable;
}

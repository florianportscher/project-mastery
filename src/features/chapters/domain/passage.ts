/**
 * The text of a marked passage as the Student sees it. KaTeX draws a
 * formula twice, once visibly and once as MathML for screen readers, and
 * both are in the selection's text: the hidden copy is left out, and a
 * block ends with a line break.
 */
export function visibleText(fragment: DocumentFragment): string {
  const copy = fragment.cloneNode(true) as DocumentFragment;
  for (const hidden of copy.querySelectorAll(".katex-mathml")) hidden.remove();
  for (const block of copy.querySelectorAll(
    "p, li, h1, h2, h3, h4, h5, h6, tr, .katex-display",
  ))
    block.append("\n");
  return (copy.textContent ?? "")
    .replace(/[ \t ]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .trim();
}

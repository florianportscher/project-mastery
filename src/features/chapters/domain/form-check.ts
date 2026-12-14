import katex from "katex";
import { paragraphsOf } from "@/features/chapters/domain/paragraphs";
import { referencesIn } from "@/features/chapters/domain/references";

/**
 * What code finds broken in a chapter's form, before the fix call
 * corrects it with the check's mistakes: a fold that isn't closed or has no
 * bold question right before it, a formula KaTeX can't read, a link or
 * picture that doesn't exist, a drawing outside its code block, and the
 * label "Answer" in a chapter that isn't English.
 */

/** One failure, by the number of its paragraph from 1, for the fix call. */
export type FormFailure = { paragraph: number; problem: string };

/** The pages a chapter may cite: by short Material name, page and its pictures. */
export type CitablePages = ReadonlyMap<string, ReadonlyMap<number, number>>;

type Context = {
  /** Short Material name → page → how many pictures it has. */
  pages: CitablePages;
  /** The Course language, an English name such as German. */
  language: string;
};

const FENCE = /^\s*(```|~~~)[^\n]*\n[\s\S]*?(?:^\s*\1\s*$|$(?![\s\S]))/gm;

/** The paragraph without fenced code blocks and inline code. */
function withoutCode(paragraph: string): string {
  return paragraph.replaceAll(FENCE, "").replaceAll(/`[^`\n]*`/g, "");
}

function brokenFormulas(text: string): string[] {
  const broken: string[] = [];
  const render = (formula: string, displayMode: boolean) => {
    try {
      katex.renderToString(formula, { displayMode, throwOnError: true });
    } catch {
      broken.push(formula);
    }
  };
  const inline = text.replaceAll(/\$\$([\s\S]+?)\$\$/g, (_, formula) => {
    render(formula as string, true);
    return "";
  });
  for (const match of inline.matchAll(/\$([^$\n]+?)\$/g)) {
    render(match[1]!, false);
  }
  return broken;
}

function referenceProblem(
  material: string,
  page: number,
  picture: number | null,
  pages: CitablePages,
): string | null {
  const pictures = pages.get(material)?.get(page);
  if (pictures === undefined) {
    return `links ${material}#${page}, a page that was not given`;
  }
  if (picture !== null && (picture < 1 || picture > pictures)) {
    return `shows picture ${material}#${page}/${picture}, which that page does not have`;
  }
  return null;
}

export function formFailures(text: string, context: Context): FormFailure[] {
  const paragraphs = paragraphsOf(text);
  const failures: FormFailure[] = [];
  const fail = (index: number, problem: string) =>
    failures.push({ paragraph: index + 1, problem });

  let openFold: number | null = null;
  paragraphs.forEach((paragraph, index) => {
    const prose = withoutCode(paragraph);
    for (const tag of prose.matchAll(/<\/?details\b[^>]*>/gi)) {
      if (tag[0].startsWith("</")) {
        openFold = null;
        continue;
      }
      if (openFold !== null) fail(openFold, "A fold is not closed.");
      openFold = index;
      const before = [...paragraphs.slice(0, index), prose.slice(0, tag.index)]
        .join("\n")
        .split("\n")
        .filter((line) => line.trim() !== "")
        .at(-1);
      if (!before || !/\*\*[^*]+\*\*/.test(before)) {
        fail(index, "A fold has no bold question right before it.");
      }
    }
    for (const formula of brokenFormulas(prose)) {
      fail(index, `The formula \`${formula}\` does not render.`);
    }
    for (const { material, page, picture } of referencesIn(prose)) {
      const problem = referenceProblem(material, page, picture, context.pages);
      if (problem) fail(index, `It ${problem}.`);
    }
    if (/<svg\b/i.test(prose)) {
      fail(index, "A drawing stands outside an `svg` code block.");
    }
    if (
      context.language !== "English" &&
      /<summary>\s*answer\s*<\/summary>/i.test(prose)
    ) {
      fail(
        index,
        `A fold is labelled "Answer" in a ${context.language} chapter.`,
      );
    }
  });
  if (openFold !== null) fail(openFold, "A fold is not closed.");
  return failures.toSorted((a, b) => a.paragraph - b.paragraph);
}

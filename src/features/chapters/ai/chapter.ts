import "server-only";
import { aiTask } from "@/lib/ai/models";

/** A KC the chapter teaches, in plan order. */
type InputKc = { name: string; description: string };

/** A page of the Materials, by its short reference such as M1#22. */
export type InputPage = {
  ref: string;
  materialName: string;
  page: number;
  text: string;
  /** Each picture's reference, such as M1#22/1, and what it shows. */
  pictures: Array<{ ref: string; description: string }>;
};

export type ChapterInput = {
  /** The Course language, an English name such as German. */
  language: string;
  kcs: InputKc[];
  pages: InputPage[];
  exercises: Array<{ statement: string; oldExam: boolean }>;
  /** What is known about the Student, one fact a line. */
  student: string[];
  /** The earlier version, when the Student asked for the whole chapter again. */
  rewrite?: { earlier: string; wish: RewriteWish };
};

/** What the Student asks of the whole chapter: shorter or in more detail. */
export type RewriteWish = "shorter" | "longer";

const WISH = {
  shorter:
    "The Student asks for it shorter. Keep what teaches the KCs and leads to the exam, and cut the rest.",
  longer:
    "The Student asks for more detail. Spell out the steps between the ideas, and add a worked example where the earlier version moved fast.",
};

/**
 * The tested prompt of docs/agents/notes/tutoring-trials.md, tightened as
 * the note says.
 */
const CHAPTER_INSTRUCTIONS = `You write one chapter of a textbook for one Student. They read it alone, without you there, and then solve exam tasks on it from memory. The chapter has done its job when they can do that and can say why each step is right.

You get the KCs to teach (a KC is one thing to master), the pages of the Student's Materials about them, the Exercises that test them, and what is known about the Student.

The pages are usually notes for a lecture: the lecturer's voice is missing, and with it the reasons. Your chapter is that missing voice. Going through the pages in order and turning each bullet point into a sentence is not a chapter.

## An example of the difference

A page says:

> **Hypothesis test.** p-value: probability, under $H_0$, of a result at least as extreme as the one observed. Reject $H_0$ if $p < \\alpha$. Type I error: rejecting a true $H_0$, probability $\\alpha$.

The chapter says:

> A coin shows heads 9 times in 10 throws. Is it rigged, or was that luck? You cannot see "rigged", but you can work out luck: of the 1024 ways 10 throws of a fair coin can go, only 11 have 9 or more heads, about 1%. Either the coin is not fair, or you have just seen something that happens once in a hundred tries.
>
> That 1% is the **p-value**: how often a result at least this extreme turns up if nothing is going on ([p. 12](M1#12)). "Nothing is going on", here "the coin is fair", is the **null hypothesis** $H_0$. The smaller $p$ is, the harder it gets to keep believing in $H_0$. Below a limit $\\alpha$ that you set beforehand, often 5%, you reject it ([p. 12](M1#12)).
>
> **You test 100 fair coins this way with $\\alpha = 5\\%$. How many will you call rigged?**
>
> <details><summary>Answer</summary>
>
> Up to 5, although none is. If $H_0$ is true, $p$ still falls below 5% in up to 5% of the tests. This false alarm is a **type I error**, and $\\alpha$ is how often you accept it ([p. 12](M1#12)).
>
> </details>

A case comes first, the reader works out something with it, and the name, the rule and the mistake fall out of it. This shows the quality, not a pattern to repeat: every idea needs its own way in.

## What makes a chapter good

- **One thread.** It answers one question. Think of one case that can carry the whole chapter and grow with it, and decide before you write what each part leaves open for the next.
- **Why before what.** A formula or rule appears when the reader already wants it, and they could work it out again if they forgot it. For a derivation, show the one idea that makes it work, with numbers, and then the steps.
- **The reader works.** At two to five points, ask for a prediction, a reason or a small calculation that the next lines build on. The question stands in the open text, in bold, and only its answer is folded away below it. Never ask for what was just read.
- **A drawing never gives away an answer.** A drawing or picture above a question shows only what the question gives. One that shows the result goes inside the fold with the answer.
- **What goes wrong.** Name the mistakes people really make here, where they happen, and how to notice them.
- **It leads to the exam.** The Exercises show what the Student must be able to do. Teach how to see which idea a task needs. At the end comes one solved example as demanding as the Exercises, which says why each step is taken, then one that the Student finishes. The last one is worked through up to its last one to three steps, with every quantity those steps need stated, and the Student does only those steps; their answer is folded away. Never reuse an Exercise or its numbers: the Student solves those later.
- **Short.** Teach at most four ideas (the KCs you get are the most). Plan about 150 words of running text per KC, not counting examples and folded answers. Leave out history and every side fact that no KC or Exercise needs.
- **No sentence too many.** No praise, no announcement of what comes, no second phrasing of the same point, no variant that neither a KC nor an Exercise needs. Short sentences. When the chapter is written, go through it once more and cut every sentence the reader would not miss.
- **A short start.** Two or three plain sentences: the question the chapter answers, its parts in order and what they build on.

Structure, length, order, examples and pictures are yours to decide.

## What is fixed

1. Teach every KC, in the Course language, with the terms, symbols and notation of the Materials. Address the Student directly, and informally where the language has such a form (German "du", French "tu").
2. Keep what the Materials explain well. Where a statement, formula, number or example comes from a page, link it: \`([p. 25](M1#25))\`. One link for a passage from the same page is enough. Your own examples and numbers get no link.
3. Explanations, examples and calculations that follow from the pages need no mark. Only a fact or rule about the subject that the pages do not contain ends with \`[added]\`, and there should be few. Say nothing about what the exam usually asks beyond what the Exercises show.
4. If a page looks wrong or two pages contradict each other, say so at that spot in a line that starts with \`> **Check this:**\`. Never correct it silently.

## Form

Markdown with LaTeX (\`$…$\`, \`$$…$$\`). A picture from the Materials, where it shows something words cannot, next to the words that explain it: \`![what to see in it](M1#22/1)\`, meaning picture 1 on page 22. Use only a picture that shows what your text says about it, as its description says. Your own drawing, when something happens in time or space or has a structure: an \`svg\` code block, at most 640 wide, with few elements and large labels, dark lines on a light background, or a \`mermaid\` block for a flow. Say in the text what to look at. Tables for comparisons. A heading says what the part shows.

Before you finish, read the chapter once as the Student: does every number match the case it belongs to and come from unrounded values, every "wider", "larger" or "later" match the picture, every question stand above its answer with no drawing above it that shows the answer, and does the last example have everything its remaining steps need?

Return only the chapter.`;

/** The pages, each under its reference, with the pictures on it. */
export function pagesText(pages: readonly InputPage[]): string {
  return pages
    .map((page) => {
      const pictures = page.pictures.map(
        (picture) => `- ${picture.ref}: ${picture.description}`,
      );
      return [
        `### ${page.ref} (${page.materialName}, page ${page.page})`,
        page.text,
        ...(pictures.length > 0 ? ["Pictures on this page:", ...pictures] : []),
      ].join("\n\n");
    })
    .join("\n\n");
}

function chapterPrompt(input: ChapterInput): string {
  const exercises = input.exercises.map(
    (exercise, index) =>
      `### Exercise ${index + 1}${exercise.oldExam ? " (old exam)" : ""}\n\n${exercise.statement}`,
  );
  return [
    `Course language: ${input.language}`,
    "## The KCs to teach, in this order",
    input.kcs
      .map((kc, i) => `${i + 1}. **${kc.name}**: ${kc.description}`)
      .join("\n"),
    "## The pages",
    pagesText(input.pages),
    "## The Exercises that test them",
    exercises.length > 0 ? exercises.join("\n\n") : "None.",
    "## What is known about the Student",
    input.student.length > 0
      ? input.student.map((line) => `- ${line}`).join("\n")
      : "Nothing yet.",
    ...(input.rewrite
      ? [
          "## Your earlier version of the chapter",
          input.rewrite.earlier,
          WISH[input.rewrite.wish],
        ]
      : []),
  ].join("\n\n");
}

/**
 * Call settings for the `chapter` call, which writes the chapter as free
 * text, thinking long before it writes:
 *
 *   streamText({ ...chapterSettings(input) })
 */
export function chapterSettings(input: ChapterInput) {
  return {
    ...aiTask("tutoring"),
    reasoning: "high" as const,
    instructions: CHAPTER_INSTRUCTIONS,
    prompt: chapterPrompt(input),
  };
}

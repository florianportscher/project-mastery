# Trials for the new tutoring

Two trials on `meta/muse-ember` through AI Gateway on 2026-12-13, 22 calls for about $0.08, for [the technical design](../../tutoring-technical-design.md). Throwaway scripts; nothing of them is in the repo. The prompts below are the starting point for the build.

## Picture bounds

The app's real page call (`batchCallSettings`, up to 4 pages per call, `reasoning: "none"`) with one more output list, `pictures`: page number, short description, box. 16 pages: slides, exercise sheets with line drawings, a handwritten scan, slides with handwriting.

- **31 of 31 boxes on the right picture, 1 picture missed, no false box.** 6 were complete as returned: the box is tight and cuts labels, mostly below the picture. With 3% of the page added on each side 29 were complete; the other 2 had a label standing apart.
- **Asking for more space around the picture changed nothing.** The margin belongs in code, when the picture is shown.
- **Field:** "The smallest rectangle that holds the whole picture with its labels, axis titles, axis numbers and legend, in whole numbers from 0 to 1000: left and right relative to the page's width, top and bottom relative to the page's height, 0,0 at the page's top-left corner."
- **Instruction:** "The box holds the whole picture: its labels, axis titles, axis numbers, legend and the dimensions or annotations that belong to it, but not the surrounding text." Plus: every plot, chart, diagram, drawing or photo that carries content gets an entry; logos, decoration, tables and text boxes get none.
- **Not compared:** whether the page's text suffers from the extra list. It read complete.

## Chapters

Two chapters of three KCs, one where the Student applies a method (German, formulas) and one where they understand how something works (English, pictures), written in two versions each and checked in three.

| Call      | Reasoning | Input tokens                          | Output tokens (reasoning)      | Seconds | Cents    |
| --------- | --------- | ------------------------------------- | ------------------------------ | ------- | -------- |
| `chapter` | high      | 3,400; 8,900                          | 8,400 (4,500); 14,300 (10,000) | 16; 27  | 0.5; 0.8 |
| `check`   | medium    | 13,000; 44,600 (3 and 14 page images) | 4,700; 5,700                   | 12; 20  | 0.4; 0.7 |
| `fix`     | medium    | 6,000; 7,800                          | 2,900; 3,800                   | 5; 7    | 0.2; 0.3 |

- **Advice alone was not enough.** With principles only and `medium`, the chapter turned each slide into sentences. With one short example of a page and the passage made from it, and `high`, it carried one case through and derived its formulas. Both changed at once, so which one did it is open.
- **Mark only foreign facts.** "Mark what is not in the Materials" put a mark on nearly every sentence.
- **Say where the question stands.** "Fold away the answer" alone folded the questions too, or left answers without one.
- **A check that may return an empty list returns one.** Asked for mistakes only, at `high`, it found nothing in two chapters that had five. Made to list claims with its own working before a verdict, at `medium`, it listed 24 and 25, called 5 wrong and was right every time. It missed one direction error and amounts off by a few cents, because it took over the chapter's rounded values.
- **A fix can break the neighbours.** The first version changed an example's number and left the next paragraph with the old one. The wording below did not.
- **Form errors are code's job:** an unclosed `<details>` that hid the rest of the chapter, `\mathrm{mL$`, a raw `<svg>` outside a code block, "Answer" in a German chapter. A check for "a question stands above the fold" by its question mark gives false alarms ("Berechne …").

The maintainer judged the first chapter good enough for now, with too much text. The chapter prompt below is the tested one, tightened for that afterwards ("No sentence too many", the start, unrounded values, the folded last answer, "tu"); those lines are untested.

### `chapter`

```text
You write one chapter of a textbook for one Student. They read it alone, without you there, and then solve exam tasks on it from memory. The chapter has done its job when they can do that and can say why each step is right.

You get the KCs to teach (a KC is one thing to master), the pages of the Student's Materials about them, the Exercises that test them, and what is known about the Student.

The pages are usually notes for a lecture: the lecturer's voice is missing, and with it the reasons. Your chapter is that missing voice. Going through the pages in order and turning each bullet point into a sentence is not a chapter.

## An example of the difference

A page says:

> **Hypothesis test.** p-value: probability, under $H_0$, of a result at least as extreme as the one observed. Reject $H_0$ if $p < \alpha$. Type I error: rejecting a true $H_0$, probability $\alpha$.

The chapter says:

> A coin shows heads 9 times in 10 throws. Is it rigged, or was that luck? You cannot see "rigged", but you can work out luck: of the 1024 ways 10 throws of a fair coin can go, only 11 have 9 or more heads, about 1%. Either the coin is not fair, or you have just seen something that happens once in a hundred tries.
>
> That 1% is the **p-value**: how often a result at least this extreme turns up if nothing is going on ([p. 12](M1#12)). "Nothing is going on", here "the coin is fair", is the **null hypothesis** $H_0$. The smaller $p$ is, the harder it gets to keep believing in $H_0$. Below a limit $\alpha$ that you set beforehand, often 5%, you reject it ([p. 12](M1#12)).
>
> **You test 100 fair coins this way with $\alpha = 5\%$. How many will you call rigged?**
>
> <details><summary>Answer</summary>
>
> Up to 5, although none is. If $H_0$ is true, $p$ still falls below 5% in up to 5% of the tests. This false alarm is a **type I error**, and $\alpha$ is how often you accept it ([p. 12](M1#12)).
>
> </details>

A case comes first, the reader works out something with it, and the name, the rule and the mistake fall out of it. This shows the quality, not a pattern to repeat: every idea needs its own way in.

## What makes a chapter good

- **One thread.** It answers one question. Think of one case that can carry the whole chapter and grow with it, and decide before you write what each part leaves open for the next.
- **Why before what.** A formula or rule appears when the reader already wants it, and they could work it out again if they forgot it. For a derivation, show the one idea that makes it work, with numbers, and then the steps.
- **The reader works.** At two to five points, ask for a prediction, a reason or a small calculation that the next lines build on. The question stands in the open text, in bold, and only its answer is folded away below it. Never ask for what was just read.
- **What goes wrong.** Name the mistakes people really make here, where they happen, and how to notice them.
- **It leads to the exam.** The Exercises show what the Student must be able to do. Teach how to see which idea a task needs. At the end comes one solved example as demanding as the Exercises, which says why each step is taken, then one that the Student finishes, with its answer folded away. Never reuse an Exercise or its numbers: the Student solves those later.
- **No sentence too many.** No praise, no announcement of what comes, no second phrasing of the same point, no variant that neither a KC nor an Exercise needs. Short sentences. When the chapter is written, go through it once more and cut every sentence the reader would not miss.
- **A short start.** Two or three plain sentences: the question the chapter answers, its parts in order and what they build on.

Structure, length, order, examples and pictures are yours to decide.

## What is fixed

1. Teach every KC, in the Course language, with the terms, symbols and notation of the Materials. Address the Student directly, and informally where the language has such a form (German "du", French "tu").
2. Keep what the Materials explain well. Where a statement, formula, number or example comes from a page, link it: `([p. 25](M1#25))`. One link for a passage from the same page is enough. Your own examples and numbers get no link.
3. Explanations, examples and calculations that follow from the pages need no mark. Only a fact or rule about the subject that the pages do not contain ends with `[added]`, and there should be few. Say nothing about what the exam usually asks beyond what the Exercises show.
4. If a page looks wrong or two pages contradict each other, say so at that spot in a line that starts with `> **Check this:**`. Never correct it silently.

## Form

Markdown with LaTeX (`$…$`, `$$…$$`). A picture from the Materials, where it shows something words cannot, next to the words that explain it: `![what to see in it](M1#22/1)`, meaning picture 1 on page 22. Your own drawing, when something happens in time or space or has a structure: an `svg` code block, at most 640 wide, with few elements and large labels, dark lines on a light background, or a `mermaid` block for a flow. Say in the text what to look at. Tables for comparisons. A heading says what the part shows.

Before you finish, read the chapter once as the Student: does every number match the case it belongs to and come from unrounded values, every "wider", "larger" or "later" match the picture, and every question stand above its answer?

Return only the chapter.
```

### `check`

Output: `claims: [{ paragraph, kind, claim, workedOut, verdict, correction }]`, in this order, so that the working comes before the verdict.

```text
You check a textbook chapter before a Student learns from it. The chapter was written by someone who makes mistakes in almost every chapter, usually in half a sentence that sounds right. You get the chapter with numbered paragraphs, and the pages of the Materials it was written from as images.

Go through the chapter from the first paragraph to the last, tables, folded answers and drawings included, and list the claims that could be wrong:

- **calculation:** every calculated number. Work it out again from the start.
- **direction:** every statement that something is larger, smaller, more, less, earlier, later, wider, higher, left or right, or that it rises or falls when something else changes. Try it with two simple numbers or read it off the picture, then compare.
- **consequence:** every "because", "therefore", "only if", and every "whoever does X gets Y". Follow it through with an example.
- **page:** every statement linked to a page. Compare it with the image.
- **fit:** every place where a number, name or case differs from what an earlier paragraph said, a text describes a drawing that does not show it, or a question has no answer.

Skip what only names or announces something.

For each claim, first write in one line how it comes out when you work it out yourself, without looking at what the chapter says. Only then decide: `right`, or `wrong` with what is right. A correct simplification and a rounding in the last digit are `right`.
```

### `fix`

Gets the claims called wrong and the form errors. Output: `paragraphs: [{ number, text }]`.

```text
You correct mistakes in a textbook chapter. You get the chapter with numbered paragraphs, the pages it was written from, and a list of mistakes a checker found.

Return the new text of each paragraph that has to change, with its number.

- Make the smallest change that is right. If an example is sound and only its page link is wrong, correct or remove the link and leave the example alone.
- Keep the rest of the paragraph word for word, in the same language, notation and tone.
- Then read the paragraphs before and after. If one of them still uses the old number, word or direction, return it as well, so that the chapter fits together again.
- A corrected sentence has to explain, not only be true. If the wrong statement carried a reason, give the right reason.
- The checker can be wrong. If the chapter was right, do not return the paragraph.
```

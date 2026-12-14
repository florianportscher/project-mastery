import { describe, expect, test } from "vitest";
import { formFailures } from "./form-check";

const pages = new Map([["M1", new Map([[12, 1]])]]);
const check = (text: string, language = "English") =>
  formFailures(text, { pages, language });

const fold = (answer = "Answer") =>
  `<details><summary>${answer}</summary>\n\nUp to 5.\n\n</details>`;

describe("formFailures", () => {
  test("a sound chapter has none", () => {
    expect(
      check(
        `A coin, $p = 0.01$ ([p. 12](M1#12)).\n\n![The curve](M1#12/1)\n\n**How many?**\n\n${fold()}\n\n\`\`\`svg\n<svg width="10"></svg>\n\`\`\``,
      ),
    ).toEqual([]);
  });

  test("a fold that is never closed", () => {
    expect(
      check("**How many?**\n\n<details><summary>Answer</summary>\n\nUp to 5."),
    ).toEqual([{ paragraph: 2, problem: "A fold is not closed." }]);
  });

  test("a fold without a bold question right before it", () => {
    expect(check(`How many?\n\n${fold()}`)).toEqual([
      { paragraph: 2, problem: "A fold has no bold question right before it." },
    ]);
  });

  test("a formula KaTeX cannot read", () => {
    expect(check("Take $5\\,\\mathrm{mL$ of it.")).toEqual([
      {
        paragraph: 1,
        problem: "The formula `5\\,\\mathrm{mL` does not render.",
      },
    ]);
  });

  test("a link or picture that does not exist", () => {
    expect(
      check("See [p. 13](M1#13), [p. 1](M2#1) and ![x](M1#12/2)."),
    ).toEqual([
      { paragraph: 1, problem: "It links M1#13, a page that was not given." },
      { paragraph: 1, problem: "It links M2#1, a page that was not given." },
      {
        paragraph: 1,
        problem: "It shows picture M1#12/2, which that page does not have.",
      },
    ]);
  });

  test("a drawing outside its code block", () => {
    expect(check('<svg width="10"><line/></svg>')).toEqual([
      {
        paragraph: 1,
        problem: "A drawing stands outside an `svg` code block.",
      },
    ]);
  });

  test("the label Answer in a chapter that isn't English", () => {
    expect(check(`**Wie viele?**\n\n${fold()}`, "German")).toEqual([
      {
        paragraph: 2,
        problem: 'A fold is labelled "Answer" in a German chapter.',
      },
    ]);
    expect(check(`**Wie viele?**\n\n${fold("Lösung")}`, "German")).toEqual([]);
  });
});

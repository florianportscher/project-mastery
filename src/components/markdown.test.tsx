import { readFileSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { render } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { Markdown } from "./markdown";

describe("Markdown", () => {
  test("shows money amounts as text and keeps inline math", () => {
    const { container } = render(
      <Markdown>{"It costs $5 and later $10, while $x^2$ is math."}</Markdown>,
    );

    expect(container.textContent).toContain("It costs $5 and later $10, while");
    expect(container.querySelectorAll(".katex")).toHaveLength(1);
    expect(container.querySelector("annotation")?.textContent).toBe("x^2");
  });

  test("renders a value from the placeholders as math, not as dollars", () => {
    // The text fillPlaceholders writes for a small and a large value
    // (src/features/study/domain/placeholders.test.ts holds the same line).
    const { container } = render(
      <Markdown>
        {String.raw`$1.602 \times 10^{-19}$ C $6.022 \times 10^{23}$ 1235`}
      </Markdown>,
    );

    expect(container.querySelectorAll(".katex")).toHaveLength(2);
    expect(container.textContent).not.toContain("$");
  });

  test("renders LaTeX that starts with a digit, and money next to it", () => {
    const { container } = render(
      <Markdown>{"Take $2x + 1$ for $5 and $10 later."}</Markdown>,
    );

    expect(container.querySelectorAll(".katex")).toHaveLength(1);
    expect(container.querySelector("annotation")?.textContent).toBe("2x + 1");
    expect(container.textContent).toContain("for $5 and $10 later.");
  });

  test("renders inline LaTeX with KaTeX", () => {
    const { container } = render(
      <Markdown>{"The area is $A = \\pi r^2$ for a circle."}</Markdown>,
    );

    const math = container.querySelector(".katex");
    expect(math).not.toBeNull();
    expect(math?.closest(".katex-display")).toBeNull();
    expect(container.querySelector("annotation")?.textContent).toBe(
      "A = \\pi r^2",
    );
  });

  test("renders block LaTeX in display mode", () => {
    const { container } = render(
      <Markdown>{"Euler:\n\n$$\ne^{i\\pi} + 1 = 0\n$$\n"}</Markdown>,
    );

    expect(container.querySelector(".katex-display .katex")).not.toBeNull();
    expect(container.querySelector("annotation")?.textContent).toBe(
      "e^{i\\pi} + 1 = 0",
    );
  });

  test("renders math with the KaTeX version whose stylesheet the app loads", () => {
    // KaTeX renames its CSS classes between versions: with two copies,
    // formulas lose their sizes, overlines and accents. The root layout loads
    // the app's `katex/dist/katex.min.css`; @streamdown/math renders through
    // rehype-katex.
    const katexVersionFrom = (from: string) => {
      const pkg = createRequire(from).resolve("katex/package.json");
      return (JSON.parse(readFileSync(pkg, "utf8")) as { version: string })
        .version;
    };
    const streamdownMath = realpathSync("node_modules/@streamdown/math");
    const rehypeKatex = createRequire(`${streamdownMath}/package.json`).resolve(
      "rehype-katex",
    );

    expect(katexVersionFrom(rehypeKatex)).toBe(
      katexVersionFrom(`${process.cwd()}/package.json`),
    );
  });

  test("renders an unterminated block while streaming", () => {
    const { container } = render(
      <Markdown streaming>{"**Step 1:** solve\n\n$$\nx^2 = 4"}</Markdown>,
    );

    // While streaming, words are split into spans for the fade-in animation.
    expect(
      container.querySelector('[data-streamdown="strong"]'),
    ).toHaveTextContent("Step 1:");
    expect(container.querySelector(".katex-display")).not.toBeNull();
  });
});

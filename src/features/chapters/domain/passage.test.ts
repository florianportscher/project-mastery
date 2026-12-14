// @vitest-environment jsdom
import { expect, test } from "vitest";
import { visibleText } from "./passage";

const fragmentOf = (html: string) => {
  const template = document.createElement("template");
  template.innerHTML = html;
  return template.content;
};

const formula = (visible: string, tex: string) =>
  `<span class="katex"><span class="katex-mathml"><math><semantics><mrow><mi>${tex}</mi></mrow><annotation>${tex}</annotation></semantics></math></span><span class="katex-html">${visible}</span></span>`;

test("an inline formula is read once, not twice", () => {
  expect(
    visibleText(fragmentOf(`<p>Let ${formula("q", "q")} be the charge.</p>`)),
  ).toBe("Let q be the charge.");
});

test("a block formula stands on its own line", () => {
  expect(
    visibleText(
      fragmentOf(
        `<p>Then</p><span class="katex-display">${formula("E=mc", "E=mc")}</span><p>holds.</p>`,
      ),
    ),
  ).toBe("Then\nE=mc\nholds.");
});

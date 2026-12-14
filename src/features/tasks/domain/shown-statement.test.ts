import { expect, it } from "vitest";
import { shownStatement } from "@/features/tasks/domain/shown-statement";

const printed = `Ein Balken trägt eine Last.

> **Figure:** Ein Balken mit zwei Lagern
> und einer Kraft F.

Berechne die Lagerkraft.

Nebenrechnung

Ende.`;

it("drops the picture description when the picture is shown, and page leftovers", () => {
  expect(shownStatement(printed, true)).toBe(
    "Ein Balken trägt eine Last.\n\nBerechne die Lagerkraft.\n\nEnde.",
  );
});

it("keeps the description when no picture is shown", () => {
  expect(shownStatement(printed, false)).toContain("**Figure:**");
  expect(shownStatement(printed, false)).toContain("und einer Kraft F.");
  expect(shownStatement(printed, false)).not.toContain("Nebenrechnung");
});

it("keeps a quote that describes no picture", () => {
  expect(shownStatement("> Wichtig: lies genau.\n\nBerechne x.", true)).toBe(
    "> Wichtig: lies genau.\n\nBerechne x.",
  );
});

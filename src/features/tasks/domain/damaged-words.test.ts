import { describe, expect, it } from "vitest";
import { damagedWords } from "@/features/tasks/domain/damaged-words";

describe("damagedWords", () => {
  it("finds a German word that lost its umlaut", () => {
    const course = "Der Körper ruht. Die Größe des Körpers ist gegeben.";
    expect(damagedWords("Ein Krper der Masse m.", course)).toEqual(["Krper"]);
    expect(damagedWords("Ein Körper der Masse m.", course)).toEqual([]);
  });

  it("finds French words that lost their accents", () => {
    const course = "La vitesse est donnée. Un résultat élevé.";
    expect(damagedWords("La vitesse est un rsultat", course)).toEqual([
      "rsultat",
    ]);
  });

  it("finds nothing in a language without such letters", () => {
    const course = "The body rests. The force is given.";
    expect(damagedWords("A bdy with frce", course)).toEqual([]);
  });

  it("leaves a word the Course itself writes that way", () => {
    expect(damagedWords("Krper", "Körper und Krper")).toEqual([]);
  });
});

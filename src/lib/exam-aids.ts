/** The Brief's answers on aids, each null until answered. */
export type ExamAids = {
  openBook: boolean | null;
  formulaSheet: boolean | null;
  calculator: boolean | null;
};

/** The aids the Brief allows, by name. */
export function aidNames(aids: ExamAids): string[] {
  return [
    aids.openBook && "Open book",
    aids.formulaSheet && "Formula sheet",
    aids.calculator && "Calculator",
  ].filter((aid): aid is string => typeof aid === "string");
}

/** Allowed aids in words, as the Brief and the Mock exam show them. */
export function aidsText(names: string[]): string {
  return names.length > 0 ? names.join(", ") : "none allowed";
}

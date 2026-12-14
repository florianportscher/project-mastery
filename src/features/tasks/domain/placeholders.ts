/**
 * The numbers of a task the AI writes (#183): its statement, steps and solution name
 * every number as a `{{variable}}` of its program, and code fills each in
 * from the program's values, so no number comes from the model's arithmetic.
 */
import { evaluate, format, isComplex, isMatrix } from "mathjs";

/**
 * A value a placeholder takes: a number with its unit, or, with `value`
 * null, the mathjs text of a vector, matrix or complex number.
 */
export type PlaceholderValue = {
  value: number | null;
  unit: string | null;
  text?: string;
};

const MAX_TEXT = 2_000;

/**
 * A vector, matrix or complex number's text at 4 significant figures; null
 * for any other text.
 */
function formatText(text: string): string | null {
  if (text.length > MAX_TEXT) return null;
  let value: unknown;
  try {
    value = evaluate(text);
  } catch {
    return null;
  }
  if (!isMatrix(value) && !isComplex(value)) return null;
  return format(value, { precision: SIGNIFICANT_FIGURES });
}

const PLACEHOLDER = /\{\{\s*([^{}]*?)\s*\}\}/g;

const SIGNIFICANT_FIGURES = 4;

/** A value from 10^6 up or below 10^-3 is written in LaTeX, not e-notation. */
const LARGE = 1e6;
const SMALL = 1e-3;

/** Course languages whose textbooks write a decimal comma. */
const DECIMAL_COMMA = new Set([
  "german",
  "french",
  "spanish",
  "italian",
  "portuguese",
  "dutch",
  "polish",
  "czech",
  "slovak",
  "slovenian",
  "croatian",
  "serbian",
  "hungarian",
  "romanian",
  "bulgarian",
  "russian",
  "ukrainian",
  "turkish",
  "swedish",
  "danish",
  "norwegian",
  "finnish",
  "greek",
  "indonesian",
  "catalan",
]);

/** The decimal mark a textbook in the Course language, an English name, uses. */
export function decimalMark(language: string): "." | "," {
  return DECIMAL_COMMA.has(language.trim().toLowerCase()) ? "," : ".";
}

const SUPERSCRIPT: Record<string, string> = {
  "0": "⁰",
  "1": "¹",
  "2": "²",
  "3": "³",
  "4": "⁴",
  "5": "⁵",
  "6": "⁶",
  "7": "⁷",
  "8": "⁸",
  "9": "⁹",
  "-": "⁻",
};

/**
 * A mathjs unit as a textbook sets it: `kN m` as `kN·m`, `m / s` as `m/s`,
 * `m^2` as `m²`, `deg` as `°`.
 */
function typesetUnit(unit: string): string {
  return unit
    .trim()
    .replace(/\bdeg(?=C|F|\b)/g, "°")
    .replace(/\bohm\b/g, "Ω")
    .replace(/^(k?N)m$/, "$1·m")
    .replace(/\^(-?\d+)/g, (_, power: string) =>
      [...power].map((c) => SUPERSCRIPT[c] ?? c).join(""),
    )
    .replace(/\s*\/\s*/g, "/")
    .replace(/(?<=[^\s/·])\s+(?=[^\s/·])/g, "·");
}

/**
 * A number at 4 significant figures, trailing zeros dropped, with its unit
 * typeset; a very large or small one as `$1.602 \times 10^{-19}$`. The
 * decimal mark is the Course language's.
 */
function formatValue(
  value: number,
  unit: string | null,
  decimal: "." | ",",
): string {
  const rounded = Number(value.toPrecision(SIGNIFICANT_FIGURES));
  const size = Math.abs(rounded);
  let number = String(rounded);
  if (size >= LARGE || (size > 0 && size < SMALL)) {
    const [mantissa, exponent] = rounded.toExponential().split("e");
    const written = decimal === "," ? mantissa!.replace(".", "{,}") : mantissa;
    number = String.raw`$${written} \times 10^{${Number(exponent)}}$`;
  } else if (decimal === ",") {
    number = number.replace(".", ",");
  }
  if (!unit) return number;
  const typeset = typesetUnit(unit);
  return typeset === "°" ? `${number}°` : `${number} ${typeset}`;
}

/** The text with each `{{variable}}` shown as its bare name, and any stray `{{` dropped. */
export function unwrapPlaceholders(text: string): string {
  return text.replace(PLACEHOLDER, "$1").replaceAll("{{", "");
}

/**
 * The text with every `{{variable}}` replaced by its value, or the error
 * naming the placeholders without a numeric value. A `{{` left over, as of
 * a malformed placeholder, is an error too; a `}}` is not, since LaTeX
 * writes one in `\frac{1}{\sqrt{2}}`.
 */
export function fillPlaceholders(
  text: string,
  values: Record<string, PlaceholderValue>,
  decimal: "." | "," = ".",
): { ok: true; text: string } | { ok: false; error: string } {
  const unresolved = new Set<string>();
  const filled = text.replace(PLACEHOLDER, (placeholder, name: string) => {
    const found = Object.hasOwn(values, name) ? values[name] : undefined;
    if (found !== undefined && found.value !== null) {
      return formatValue(found.value, found.unit, decimal);
    }
    const text = found?.text === undefined ? null : formatText(found.text);
    if (text === null) {
      unresolved.add(placeholder);
      return placeholder;
    }
    return text;
  });
  if (unresolved.size > 0) {
    return {
      ok: false,
      error: `Unresolved placeholders: ${[...unresolved].join(", ")}. Each must name a variable the program assigns a number, a quantity, a vector, a matrix or a complex number to.`,
    };
  }
  if (filled.includes("{{")) {
    return {
      ok: false,
      error:
        "A malformed placeholder is left: write each number as {{variable}}.",
    };
  }
  return { ok: true, text: filled };
}

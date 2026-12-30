/**
 * Drawings of a chapter. The writer names a kind and its data; what is drawn
 * from it, and how it looks, is code (`components/drawing.tsx`). A block that
 * cannot be drawn throws an error that tells the writer what it needs.
 */

export type TreeNode = { edge: string; label: string; children: TreeNode[] };

export type Drawing = { title: string } & (
  | {
      kind: "bars";
      unit: string;
      bars: Array<{ label: string; value: number; note: string }>;
    }
  | {
      kind: "curve";
      x: { label: string; from: number; to: number };
      y: string;
      /** Points in order; null where the function has no value. */
      curves: Array<{ label: string; values: Array<number | null> }>;
      points: Array<{ x: number; y: number; label: string }>;
    }
  | { kind: "tree"; roots: TreeNode[] }
  | { kind: "steps"; steps: Array<{ label: string; next: string }> }
);

/** Points of a curve, evenly over its range. */
const CURVE_POINTS = 121;

export function parseDrawing(kind: string, source: string): Drawing {
  const lines = source.split("\n").filter((line) => line.trim());
  const all = (key: string) =>
    lines.flatMap((line) => {
      const match = new RegExp(`^\\s*${key}:\\s*(.*)$`, "i").exec(line);
      return match ? [match[1]!.split("|").map((part) => part.trim())] : [];
    });
  const title = all("title")[0]?.join(" | ") ?? "";
  const rest = lines.filter((line) => !/^\s*title:/i.test(line));

  switch (kind) {
    case "bars": {
      const bars = all("bar").map(([label = "", value = "", note = ""]) => ({
        label,
        value: value === "" ? NaN : Number(value),
        note,
      }));
      if (
        bars.length === 0 ||
        bars.some((bar) => !bar.label || !Number.isFinite(bar.value))
      ) {
        throw new Error(
          "bars needs lines such as `bar: Monday | 3`, with a plain number.",
        );
      }
      return { kind, title, unit: all("y")[0]?.[0] ?? "", bars };
    }
    case "curve": {
      const range =
        /^(.*?),?\s*(-?[\d.]+)\s*(?:to|bis|\.\.)\s*(-?[\d.]+)\s*$/i.exec(
          all("x")[0]?.[0] ?? "",
        );
      const from = Number(range?.[2]);
      const to = Number(range?.[3]);
      const formulas = all("f");
      if (!range || !(from < to) || formulas.length === 0) {
        throw new Error(
          "curve needs `x: name, 0 to 10` and at least one line `f: 2*x | label`.",
        );
      }
      if (formulas.length > 3) {
        throw new Error("curve shows at most three lines `f:`.");
      }
      const points = all("point").map(([place = "", label = ""]) => {
        const [x = NaN, y = NaN] = place.split(",").map(Number);
        if (!Number.isFinite(x) || !Number.isFinite(y)) {
          throw new Error(
            "point needs two plain numbers: `point: 4, 32 | label`.",
          );
        }
        return { x, y, label };
      });
      const curves = formulas.map(([formula = "", label = ""]) => {
        const f = parseFormula(formula);
        const values = Array.from({ length: CURVE_POINTS }, (_, i) => {
          const y = f(from + ((to - from) * i) / (CURVE_POINTS - 1));
          return Number.isFinite(y) ? y : null;
        });
        if (values.every((value) => value === null)) {
          throw new Error(
            `"${formula}" has no value between ${from} and ${to}.`,
          );
        }
        return { label, values };
      });
      return {
        kind,
        title,
        x: { label: range[1]!.trim(), from, to },
        y: all("y")[0]?.[0] ?? "",
        curves,
        points,
      };
    }
    case "tree": {
      const root: TreeNode = { edge: "", label: "", children: [] };
      const open = [{ depth: -1, node: root }];
      for (const line of rest) {
        const match = /^(\s*)[-*]\s*(?:\[([^\]]*)\]\s*)?(.*)$/.exec(line);
        if (!match) continue;
        const depth = match[1]!.length;
        const node = { edge: match[2] ?? "", label: match[3]!, children: [] };
        while (open.at(-1)!.depth >= depth) open.pop();
        open.at(-1)!.node.children.push(node);
        open.push({ depth, node });
      }
      if (root.children.length === 0) {
        throw new Error(
          "tree needs indented lines such as `- question` and `  - [yes] answer`.",
        );
      }
      return { kind, title, roots: root.children };
    }
    case "steps": {
      const steps: Array<{ label: string; next: string }> = [];
      for (const line of rest) {
        const arrow = /^\s*(?:->|→)\s*(.*)$/.exec(line);
        if (!arrow) steps.push({ label: line.trim(), next: "" });
        else if (steps.length > 0) steps.at(-1)!.next = arrow[1]!;
      }
      if (steps.length < 2) {
        throw new Error(
          "steps needs at least two lines, with `-> why` between them.",
        );
      }
      return { kind, title, steps };
    }
    default:
      throw new Error(
        `There is no drawing "${kind}". Kinds: curve, bars, tree, steps.`,
      );
  }
}

const FUNCTIONS: Record<string, (x: number) => number> = {
  log2: Math.log2,
  ln: Math.log,
  exp: Math.exp,
  sqrt: Math.sqrt,
  sin: Math.sin,
  cos: Math.cos,
  abs: Math.abs,
};

type Formula = (x: number) => number;

/** A formula of x, read by hand, so that no text of a model runs as code. */
function parseFormula(source: string): Formula {
  const tokens =
    source.match(/\d+(?:\.\d+)?(?:e[+-]?\d+)?|\*\*|[a-z]\w*|\S/gi) ?? [];
  let at = 0;
  const wrong = () =>
    new Error(
      `The formula "${source}" may only use x, numbers, + - * / ** and ${Object.keys(FUNCTIONS).join(", ")}.`,
    );
  const take = (token: string) => {
    if (tokens[at] !== token) return false;
    at += 1;
    return true;
  };

  const sum = (): Formula => {
    let left = product();
    for (;;) {
      const a = left;
      if (take("+")) {
        const b = product();
        left = (x) => a(x) + b(x);
      } else if (take("-")) {
        const b = product();
        left = (x) => a(x) - b(x);
      } else return left;
    }
  };
  const product = (): Formula => {
    let left = signed();
    for (;;) {
      const a = left;
      if (take("*")) {
        const b = signed();
        left = (x) => a(x) * b(x);
      } else if (take("/")) {
        const b = signed();
        left = (x) => a(x) / b(x);
      } else return left;
    }
  };
  // As in Python, -x**2 is -(x**2) and 2**-x works.
  const signed = (): Formula => {
    if (take("-")) {
      const a = signed();
      return (x) => -a(x);
    }
    if (take("+")) return signed();
    const base = atom();
    if (!take("**")) return base;
    const exponent = signed();
    return (x) => base(x) ** exponent(x);
  };
  const atom = (): Formula => {
    const token = tokens[at++];
    if (token === undefined) throw wrong();
    if (token === "x") return (x) => x;
    if (/^\d/.test(token)) return () => Number(token);
    const call = Object.hasOwn(FUNCTIONS, token) ? FUNCTIONS[token] : undefined;
    if (token !== "(" && !(call && take("("))) throw wrong();
    const inner = sum();
    if (!take(")")) throw wrong();
    return call ? (x) => call(inner(x)) : inner;
  };

  const formula = sum();
  if (at < tokens.length) throw wrong();
  return formula;
}

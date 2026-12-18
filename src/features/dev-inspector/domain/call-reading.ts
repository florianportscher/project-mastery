import {
  callAnswer,
  promptParts,
  type Origin,
  type PromptPart,
} from "@/features/dev-inspector/domain/prompt-parts";
import type { DevCall, DevCallDetail } from "@/features/dev-inspector/types";

/** What each call is for, in the words of someone reading a session. */
const CALL_NAMES: Record<string, { title: string; does: string }> = {
  "own-start": {
    title: "Answer the own question",
    does: "Answers the Student's question from the Materials, or reads the exercise on their photo, and names its KCs.",
  },
  "quick-questions": {
    title: "Write quick questions",
    does: "Writes one or two multiple-choice questions that find out what the Student already knows.",
  },
  chapter: {
    title: "Write the chapter",
    does: "Writes the chapter from the KCs, the pages and what is known about the Student.",
  },
  check: {
    title: "Check the chapter",
    does: "Lists every claim of the chapter that could be wrong and works each out again.",
  },
  fix: {
    title: "Fix the chapter",
    does: "Rewrites the paragraphs the check found wrong.",
  },
  ask: {
    title: "Answer a question about the chapter",
    does: "Replies to the Student and rewrites the paragraphs that were unclear.",
  },
  tasks: {
    title: "Prepare tasks",
    does: "Writes the tasks, or takes real Exercises, with their solution in steps.",
  },
  solve: {
    title: "Solve a task blind",
    does: "Solves the task without seeing its solution, so code can compare the two results.",
  },
  help: {
    title: "Give help",
    does: "Gives a hint or answers a side question during a task.",
  },
  feedback: {
    title: "Judge the answer",
    does: "Reads the Student's answer and lists the flaws of each step.",
  },
  graph: {
    title: "Compare the concept graph",
    does: "Compares what the Student drew with the Knowledge map and the chapters.",
  },
};

export const callName = (name: string) =>
  CALL_NAMES[name] ?? { title: name, does: "" };

/** A stretch of a call's cost bar. */
export type CostShare = {
  of: Origin | "answer" | "reasoning";
  tokens: number;
  cost: number;
};

/** A call read for a person: what went in, part by part, and what came out. */
export type CallReading = {
  call: DevCall;
  parts: PromptPart[];
  reasoning: string[];
  answer: unknown;
  /** What came of it in one line; empty when there is nothing to say. */
  outcome: string;
  shares: CostShare[];
};

/** Characters a token stands for, on average, in these prompts. */
const CHARS_PER_TOKEN = 3.5;

/**
 * Where a call's tokens and cost go. Input and output are billed as one
 * number each. The input is split by each part's share of the characters;
 * with images, the text counts 3.5 characters a token and the images take
 * the rest. Reasoning is the recorded count.
 */
function costShares(call: DevCall, parts: readonly PromptPart[]): CostShare[] {
  const input = call.inputTokens + call.cachedTokens;
  const chars = parts.reduce((sum, p) => sum + p.text.length, 0);
  const images = parts.reduce((sum, p) => sum + p.images.length, 0);
  const text =
    images > 0 ? Math.min(input, Math.round(chars / CHARS_PER_TOKEN)) : input;
  const shares = new Map<CostShare["of"], number>();
  const add = (of: CostShare["of"], tokens: number) => {
    if (tokens > 0) shares.set(of, (shares.get(of) ?? 0) + tokens);
  };
  for (const p of parts) {
    add(p.origin, chars > 0 ? (text * p.text.length) / chars : 0);
    add(p.origin, images > 0 ? ((input - text) * p.images.length) / images : 0);
  }
  const reasoning = call.reasoningTokens ?? 0;
  add("answer", call.outputTokens - reasoning);
  add("reasoning", reasoning);
  const perInput = input > 0 ? (call.inputCost ?? 0) / input : 0;
  const perOutput =
    call.outputTokens > 0 ? (call.outputCost ?? 0) / call.outputTokens : 0;
  return inOrder(
    [...shares].map(([of, tokens]) => ({
      of,
      tokens,
      cost:
        tokens * (of === "answer" || of === "reasoning" ? perOutput : perInput),
    })),
  );
}

/** The order of a bar: what went in as it is sent, then what came out. */
const SHARE_ORDER: Array<CostShare["of"]> = [
  "instructions",
  "code",
  "map",
  "materials",
  "ai",
  "student",
  "other",
  "reasoning",
  "answer",
];
const inOrder = (shares: CostShare[]) =>
  shares.toSorted(
    (a, b) => SHARE_ORDER.indexOf(a.of) - SHARE_ORDER.indexOf(b.of),
  );

/** The shares of several calls added up. */
export function sumShares(readings: readonly CallReading[]): CostShare[] {
  const total = new Map<CostShare["of"], CostShare>();
  for (const share of readings.flatMap((r) => r.shares)) {
    const sum = total.get(share.of) ?? { of: share.of, tokens: 0, cost: 0 };
    sum.tokens += share.tokens;
    sum.cost += share.cost;
    total.set(share.of, sum);
  }
  return inOrder([...total.values()]);
}

type Fields = Record<string, unknown>;
const listOf = (value: unknown): Fields[] =>
  Array.isArray(value)
    ? value.filter((v): v is Fields => typeof v === "object" && v !== null)
    : [];
const count = (n: number, one: string, many = `${one}s`) =>
  `${n} ${n === 1 ? one : many}`;

/** What came of a call, in one line. */
function outcomeOf(name: string, answer: unknown): string {
  if (name === "chapter" && typeof answer === "string")
    return `${count(answer.split(/\s+/).filter(Boolean).length, "word")}`;
  if (typeof answer !== "object" || answer === null || Array.isArray(answer))
    return "";
  const a = answer as Fields;
  switch (name) {
    case "quick-questions":
      return count(listOf(a.questions).length, "question");
    case "check": {
      const claims = listOf(a.claims);
      const wrong = claims.filter((c) => c.verdict === "wrong").length;
      return `${count(claims.length, "claim")} checked, ${wrong} wrong`;
    }
    case "fix":
      return `${count(listOf(a.paragraphs).length, "paragraph")} rewritten`;
    case "ask": {
      const changed = listOf(a.paragraphs).length;
      return changed > 0
        ? `Replied and rewrote ${count(changed, "paragraph")}`
        : "Replied, the text stays";
    }
    case "tasks":
      return count(listOf(a.tasks).length, "task");
    case "solve": {
      const missing = Array.isArray(a.missing) ? a.missing.length : 0;
      const results = count(listOf(a.finalAnswers).length, "final result");
      return missing > 0
        ? `${results}; ${count(missing, "thing")} missing in the task`
        : results;
    }
    case "feedback": {
      if (a.readable === false) return "Could not read the photos";
      return listOf(a.steps)
        .map((step, i) => {
          const kinds = listOf(step.flaws).map((flaw) => String(flaw.kind));
          const said =
            typeof step.judgement === "string"
              ? step.judgement
              : kinds.join(" + ") || "no flaw";
          return `step ${i + 1}: ${said}`;
        })
        .join(" · ");
    }
    case "graph":
      return `${count(listOf(a.wrong).length, "wrong arrow")}, ${listOf(a.missing).length} missing`;
    default:
      return "";
  }
}

/** A traced call with its input and output, read for a person. */
export function readCall(detail: DevCallDetail): CallReading {
  const { input, output, ...call } = detail;
  const parts = promptParts(call.name, input);
  const { reasoning, answer } = callAnswer(output);
  return {
    call,
    parts,
    reasoning,
    answer,
    outcome: outcomeOf(call.name, answer),
    shares: costShares(call, parts),
  };
}

/** A call whose input and output could not be read: its figures only. */
export const unreadCall = (call: DevCall): CallReading => ({
  call,
  parts: [],
  reasoning: [],
  answer: null,
  outcome: "",
  shares: costShares(call, []),
});

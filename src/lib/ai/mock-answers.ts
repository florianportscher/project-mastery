import "server-only";
import type { AiTask } from "./models";

const json = (answer: (sent: string) => object) => (sent: string) =>
  JSON.stringify(answer(sent));

const materialIn = (sent: string) => /^MATERIAL: (.+)$/m.exec(sent)?.[1] ?? "";

/** The kind of a Material by its name, so that a test can choose it. */
const kindOf = (name: string) =>
  /solution/i.test(name)
    ? "solutions"
    : /exam/i.test(name)
      ? "exam"
      : /sheet/i.test(name)
        ? "exercises"
        : "teaching";

/** The numbers of the passages a call was sent. */
const passagesIn = (sent: string) =>
  [...sent.matchAll(/^\[(\d+)\] p\. /gm)].map(([, number]) => Number(number));

/** The exercises a call was sent, and whether each stands on a sheet. */
function exercisesIn(sent: string) {
  const [, exercises = ""] = sent.split(/^(?:EXERCISES|WHAT THE OLD.*)$/m);
  let isSheet = false;
  return exercises.split("\n").flatMap((line) => {
    const [, number] = /^(\d+)\. /.exec(line) ?? [];
    if (number) return [{ exercise: Number(number), isSheet }];
    if (line) isSheet = line.endsWith("(exercise sheet)");
    return [];
  });
}

/**
 * What the mock answers for tasks whose answers point to what they were sent,
 * or have marked parts, which code reads. The answer to a task that a test
 * hands in is right when it has the word "right" in it.
 */
const ANSWERS: Partial<Record<AiTask, (sent: string) => string>> = {
  find_parts: json((sent) => ({
    parts: [
      { title: materialIn(sent), kind: kindOf(materialIn(sent)), from: 1 },
    ],
  })),
  cut_topics: json((sent) => {
    const passages = passagesIn(sent);
    const middle = Math.ceil(passages.length / 2);
    return {
      place: "",
      plan: [],
      topics: [passages.slice(0, middle), passages.slice(middle)]
        .filter((own) => own.length > 0)
        .map((own, index) => ({
          title: `Mock topic ${index + 1} of ${materialIn(sent)}`,
          question: "What does this part explain?",
          passages: [{ from: own[0], to: own.at(-1) }],
          terms: [],
        })),
      aside: [],
    };
  }),
  list_tasks: json((sent) => {
    const [first = 1] = passagesIn(sent);
    const question = (label: string, points: number, asks: string) => ({
      label,
      points,
      asks,
    });
    return {
      tasks: [
        {
          label: "Problem 1",
          from: first,
          to: first,
          questions: [
            question("a)", 6, "Mock question about the first topic"),
            question("b)", 4, "Mock question about something else"),
          ],
          points: 10,
        },
      ],
    };
  }),
  join_parts: json((sent) => ({
    order: [...sent.matchAll(/^MATERIAL (\d+) /gm)].map(([, n]) => Number(n)),
    same: [],
    announced: [],
    needs: [{ topic: 2, needs: [{ uses: "mock term", topic: 1 }] }],
  })),
  place_questions: json(() => ({
    placed: [
      { question: 1, topic: 1 },
      { question: 2, topic: null },
    ],
  })),
  // What stands on a sheet counts fully, and in a lecture a little.
  group_exercises: json((sent) => ({
    groups: [
      { group: "A", name: "Mock exercise sheets" },
      { group: "B", name: "Mock quick checks" },
    ],
    sorted: exercisesIn(sent).map(({ exercise, isSheet }) => ({
      exercise,
      group: isSheet ? "A" : "B",
    })),
  })),
  grade_exercises: json((sent) => ({
    graded: exercisesIn(sent).map(({ exercise, isSheet }) => ({
      exercise,
      minutes: isSheet ? 10 : 1,
      counts: isSheet ? "full" : "little",
    })),
  })),
  match_solutions: json((sent) => {
    const [first = 1] = passagesIn(sent);
    return {
      solves: [{ solution: "1 a)", from: first, to: first, question: 1 }],
    };
  }),
  try_task: (sent) => {
    // A figure of the exercises, when the call got the picture of one.
    const figure = /page of the exercises with a figure: (.+ p\. \d+)/.exec(
      sent,
    )?.[1];
    return `=== TASK ===
Mock task: what is $2 + 2$?
=== SOURCE ===
none
=== FIGURE ===
${figure ?? "none"}`;
  },
  solve: () => `=== FLAW ===
none
=== RESULT ===
4
=== SOLUTION ===
$2 + 2 = 4$
=== NEEDED ===
the result
=== DEFENSIBLE ===
none`,
  check_answer: (sent) => {
    const answer = sent.split("THE STUDENT'S ANSWER").at(-1)!;
    return /\bright\b/i.test(answer)
      ? `=== VERDICT ===
verdict: correct
place: -
mistake: -
right: all
=== TO THE STUDENT ===
Mock feedback: that is right.`
      : `=== VERDICT ===
verdict: wrong
place: the sum
mistake: Mock mistake: they multiplied.
right: none
=== TO THE STUDENT ===
Mock feedback: the sum does not hold.`;
  },
  // Complete with the word "right" in what the Student says last.
  check_explanation: (sent) =>
    /\bright\b/i.test(sent.split("WHAT THE STUDENT SAYS NOW").at(-1)!)
      ? `=== VERDICT ===
verdict: complete
place: -
mistake: -
=== TO THE STUDENT ===
Mock feedback: that is the core.`
      : `=== VERDICT ===
verdict: gap
place: -
mistake: Mock gap: when it is used.
=== TO THE STUDENT ===
Mock feedback: and when is it used?`,
  // Another one each time, by the number of tasks before it.
  next_task: (sent) => `=== SHOWS ===
that they can add
=== TASK ===
Mock next task ${sent.split("A TASK AFTER THE CHAPTER").length}: what is $3 + 3$?
=== SOURCE ===
none
=== FIGURE ===
none`,
  chapter_sources: () => `=== USE ===
D1.1 | core | what it is
=== MISSING ===
- why it holds`,
  chapter_plan: () => `=== KIND ===
full
=== GAIN ===
Add small numbers.
=== WHAT THE PASSAGES TEACH ===
Counting on | Script p. 1 | part 1
=== OPENING ===
This topic is about adding.
=== PARTS ===
part: What is two and two?
=== QUESTIONS TO EXPLAIN ALONG ===
Mock question: what does one begin with?
Mock question: how does it go on?`,
  chapter_write: (sent) => {
    const place = /\[([^\]\n]+ p\. \d+)[^\]\n]*\]/.exec(sent)?.[1];
    return `=== CHAPTER ===
# Mock chapter

Ana has 2 apples and gets 2 more. ${place ? `[[${place}]]` : ""}

$$
2 + 2 = 4
$$

:::ask What if she gets none?
She keeps **2**.
:::

\`\`\`draw bars
title: Apples
y: apples
bar: Before | 2
bar: After | 4
\`\`\`

\`\`\`draw curve
title: Apples over time
x: days, 0 to 10
y: apples
f: 2 + 2*x | Ana
f: 20 - x | Ben
point: 6, 14 | the same
\`\`\`

## Solving a task

Count on from the larger number.`;
  },
  chapter_reader: () => `=== PROBLEMS ===
none
=== CUT ===
none`,
  chapter_facts: () => `=== CLAIMS ===
2 + 2 = 4 | counted | holds
=== PROBLEMS ===
none`,
  chapter_correct: () => "",
  chapter_passage: (sent) => {
    const [, mark = ""] = /THE MARK\n(.+)/.exec(sent) ?? [];
    return mark === "wrong"
      ? `=== DECISION ===
keep
=== PASSAGE ===
=== REPLY ===
Mock reply: it is right, count it yourself.`
      : `=== DECISION ===
replace
=== PASSAGE ===
Mock passage: written anew because it was ${mark}.
=== REPLY ===
Mock reply: said in other words.`;
  },
  answer_question: (sent) => {
    const place = /\[([^\]\n]+ p\. \d+)[^\]\n]*\]/.exec(sent)?.[1];
    const question = sent.split("THE STUDENT ASKS\n").at(-1)!;
    return `Mock answer to "${question}": count on. ${place ? `[[${place}]]` : ""}`;
  },
};

/** The task in a call's Gateway tags. */
function taskOf(providerOptions: unknown): AiTask | undefined {
  const { tags = [] } =
    (providerOptions as { gateway?: { tags?: string[] } } | undefined)
      ?.gateway ?? {};
  return tags.find((tag) => tag.startsWith("task:"))?.slice(5) as
    AiTask | undefined;
}

/** The answer for a call's task, if it needs its own. */
export function mockAnswer(
  providerOptions: unknown,
  sent: string,
): string | null {
  const task = taskOf(providerOptions);
  return (task && ANSWERS[task]?.(sent)) ?? null;
}

/** The plan of a chapter calculates first, so that tests run real Python. */
export const mockPython = (providerOptions: unknown): string | null =>
  taskOf(providerOptions) === "chapter_plan"
    ? "import sympy\nprint('Python says', sympy.Integer(2) + 2)"
    : null;

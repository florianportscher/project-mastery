/**
 * A run explained to somebody who has never seen the code. Each feature
 * writes the texts of its own steps next to the code they describe and fills
 * in what one run did from its record, so the developer view and the agent
 * CLI show the same and neither knows how the feature works.
 */

/** What a step or an AI call is for, in plain words. */
export type StepText = {
  title: string;
  does: string;
  gets: string;
  gives: string;
  /** Where the result goes: what uses it next and where it is stored. */
  then: string;
};

export type StoryCall = {
  id: string;
  /** What it worked on, such as "Lecture 5, p. 1–20". */
  about: string;
  /** What came out, such as "19 sections". */
  gave: string;
  /** Asked for by an earlier attempt, whose stored answer was used again. */
  reused: boolean;
};

/** Column and row in the diagram, from 0. */
type Spot = { at: [number, number] };

export type StoryStep = StepText &
  Spot & {
    id: string;
    /** Who does the work: a model, or our own code without one. */
    by: "ai" | "code";
    /** What came out in this run; null when it didn't get that far. */
    gave: string | null;
    calls: StoryCall[];
  };

/** Something that is no step: what goes in, what is stored, what is dropped. */
type StoryPlace = Spot & {
  id: string;
  title: string;
  kind: "source" | "stored" | "dropped";
};

/** What goes from one step or place to another, such as "484 sections". */
type StoryFlow = { from: string; to: string; what: string };

export type RunStory = {
  /** What the whole run is for. */
  about: string;
  steps: StoryStep[];
  places: StoryPlace[];
  flows: StoryFlow[];
};

/** "1 topic", "2 topics", and "no topics" for none. */
export const counted = (count: number, one: string, many = `${one}s`) =>
  `${count === 0 ? "no" : count} ${count === 1 ? one : many}`;

/** 1, 2, 3, 7 as "p. 1–3, 7", in the order given. */
export function pagesText(pages: readonly number[]): string {
  const runs: Array<[number, number]> = [];
  for (const page of pages) {
    const run = runs.at(-1);
    if (run && (page === run[1] || page === run[1] + 1)) run[1] = page;
    else runs.push([page, page]);
  }
  return `p. ${runs.map(([from, to]) => (from === to ? from : `${from}–${to}`)).join(", ")}`;
}

/** The diagram as text for an agent, as a Mermaid flowchart. */
export function diagramText({ steps, places, flows }: RunStory): string {
  const text = (words: string) => words.replaceAll('"', "'");
  const SHAPES = {
    source: ['[("', '")]'],
    stored: ['[("', '")]'],
    dropped: ['(["', '"])'],
  } as const;
  return [
    "flowchart TB",
    ...steps.map(({ id, title, by, calls }, index) => {
      const who =
        by === "code" ? "our code" : `AI, ${counted(calls.length, "call")}`;
      return `  ${id}["${index + 1}. ${text(title)}<br/>${who}"]`;
    }),
    ...places.map(({ id, title, kind }) => {
      const [open, close] = SHAPES[kind];
      return `  ${id}${open}${text(title)}${close}`;
    }),
    ...flows.map(
      ({ from, to, what }) => `  ${from} -->|"${text(what)}"| ${to}`,
    ),
  ].join("\n");
}

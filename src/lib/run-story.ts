import { STEP_LIMIT_MS } from "@/lib/ai/call-timeout";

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
    /** Who does it: a model, our own code without one, or the Student. */
    by: "ai" | "code" | "student";
    /** Which part of a long run it belongs to, such as "The chapter". */
    part?: string;
    /** What came out in this run; null when it didn't get that far. */
    gave: string | null;
    calls: StoryCall[];
    /** How many seconds the Student waited for it, where that is known. */
    waited?: number;
  };

/** Something the Student did, and how long the tutor then took. */
export type StoryMoment = {
  did: string;
  /** Seconds since the tutor was done, or since what they did before. */
  after: number | null;
  /** Null when no work of the tutor followed. */
  wait: {
    seconds: number;
    /** Whether the record says how it ended. */
    ended: boolean;
    /**
     * What the time went into; together they are the whole wait. The step is
     * null for a pause.
     */
    parts: Array<{ step: string | null; title: string; seconds: number }>;
    /** What the Student got, and after how many seconds. */
    got: Array<{ what: string; after: number }>;
    /** Steps that worked at the same time without making it longer. */
    beside: string[];
  } | null;
  /** Steps that worked while the Student did something else. */
  meanwhile: string[];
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
  /** What the Student did and waited for, in order, where they took part. */
  moments?: StoryMoment[];
};

/** "1 topic", "2 topics", and "no topics" for none. */
export const counted = (count: number, one: string, many = `${one}s`) =>
  `${count === 0 ? "no" : count} ${count === 1 ? one : many}`;

/** "7.9 s", "3 min 20 s", "2 h 5 min". */
export function spanText(seconds: number): string {
  if (seconds < 59.95) return `${seconds.toFixed(1)} s`;
  const whole = Math.round(seconds);
  const minutes = Math.floor(whole / 60);
  if (minutes < 60) {
    return whole % 60 > 0 ? `${minutes} min ${whole % 60} s` : `${minutes} min`;
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 48) {
    return minutes % 60 > 0 ? `${hours} h ${minutes % 60} min` : `${hours} h`;
  }
  return `${Math.round(hours / 24)} days`;
}

/**
 * The longest that the tools between two calls can take, in seconds: they run
 * in one step. In a longer gap the work had stopped, or waited for something.
 */
export const LONGEST_GAP = STEP_LIMIT_MS / 1000;

/** How long the Student waited in all, and out of how much time. */
export function waitText(moments: readonly StoryMoment[]): string {
  const sum = (of: (moment: StoryMoment) => number) =>
    moments.reduce((total, moment) => total + of(moment), 0);
  const waited = sum(({ wait }) => wait?.seconds ?? 0);
  const all = waited + sum(({ after }) => after ?? 0);
  return `The student waited ${spanText(waited)} of ${spanText(all)}`;
}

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
      const who = {
        ai: `AI, ${counted(calls.length, "call")}`,
        code: "our code",
        student: "the student",
      }[by];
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

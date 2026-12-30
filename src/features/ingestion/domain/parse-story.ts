import { z } from "zod";
import { PAGES_PER_BATCH } from "@/features/ingestion/domain/page-batches";
import type { RecordedCall } from "@/lib/ai/recorded-call";
import {
  counted,
  pagesText,
  type RunStory,
  type StepText,
} from "@/lib/run-story";

/** What the AI call of a parse is for, as the developer view explains it. */
export const INGEST_TASK_TEXT: StepText = {
  title: "Read the pages",
  does: `Writes down what stands on up to ${PAGES_PER_BATCH} pages at a time, in pieces that each have one kind: heading, content, exercise, solution or admin (about the course or the exam, such as an agenda). It must not summarize or solve anything.`,
  gets: "A picture of each page, the text the PDF itself holds for it, and the last piece before these pages.",
  gives:
    "The pieces as text with formulas, the places of pictures, the language, and the pages it left out because there is nothing to learn on them.",
  then: "Stored page by page in material_pages. If a call fails, its pages are read again one by one.",
};

const CODE_TEXTS = {
  open: {
    title: "Open the file",
    does: "Counts the pages and skips those that a later page only adds to, such as slides that appear line by line.",
    gets: "The file the student uploaded.",
    gives: "The pages to read.",
    then: "They are turned into pictures for the AI. Blank pages are skipped on the way.",
  },
  cut: {
    title: "Cut into chunks",
    does: "Joins pieces that go on over a page break and puts each one under the heading before it.",
    gets: "The pieces of all pages.",
    gives: "Chunks: passages with their pages, kind and heading.",
    then: "Stored in chunks. The preparation of the course and the chapters read these, never the file.",
  },
} satisfies Record<string, StepText>;

const startedSchema = z.object({
  pages: z.number(),
  toRead: z.number(),
  overlays: z.array(z.number()),
});
const readSchema = z.object({
  pages: z.array(
    z.object({ page: z.number(), skipped: z.string().optional() }),
  ),
});
const answerSchema = z.object({ units: z.array(z.unknown()) });

const inPageOrder = (calls: readonly RecordedCall[]) =>
  calls
    .map((call) => ({
      call,
      pages: [...call.sent.matchAll(/^Page (\d+)$/gm)].map(([, page]) =>
        Number(page),
      ),
    }))
    .toSorted((a, b) => (a.pages[0] ?? 0) - (b.pages[0] ?? 0));

/** The parse of one Material, explained step by step from its record. */
export function parseStory(
  events: ReadonlyArray<{ type: string; data: unknown }>,
  calls: readonly RecordedCall[],
): RunStory {
  const dataOf = (type: string) =>
    events.filter((event) => event.type === type).map(({ data }) => data);
  const started = startedSchema.safeParse(dataOf("parse_started")[0]).data;
  const read = dataOf("pages_read").flatMap(
    (data) => readSchema.safeParse(data).data?.pages ?? [],
  );
  const withText = read.filter(({ skipped }) => !skipped).length;
  const isDone = dataOf("parse_finished").length > 0;
  const left = read.length - withText + (started?.overlays.length ?? 0);
  const pages = started ? counted(started.pages, "page") : "pages";
  const toRead = started ? counted(started.toRead, "page") : "pages";
  const pieces = calls.reduce(
    (sum, { answer }) =>
      sum + (answerSchema.safeParse(answer).data?.units.length ?? 0),
    0,
  );

  return {
    about:
      "Reading a material turns the pages of a file into text the app can work with. It happens once for each upload. Everything later builds on this text and never sees the pages again, except where a picture is shown.",
    steps: [
      {
        ...CODE_TEXTS.open,
        id: "open",
        at: [1, 0],
        by: "code",
        gave: started ? `${toRead} to read of ${pages}` : null,
        calls: [],
      },
      {
        ...INGEST_TASK_TEXT,
        id: "ingest",
        at: [2, 0],
        by: "ai",
        gave:
          read.length > 0
            ? `${counted(pieces, "piece")} from ${counted(withText, "page")}`
            : null,
        calls: inPageOrder(calls).map(({ call, pages: sent }) => {
          const { data } = answerSchema.safeParse(call.answer);
          return {
            id: call.id,
            about: pagesText(sent),
            gave: data ? counted(data.units.length, "piece") : "nothing usable",
            reused: false,
          };
        }),
      },
      {
        ...CODE_TEXTS.cut,
        id: "cut",
        at: [3, 0],
        by: "code",
        gave: isDone ? "the chunks" : null,
        calls: [],
      },
    ],
    places: [
      { id: "file", at: [0, 0], kind: "source", title: "The uploaded file" },
      { id: "left", at: [2, 1], kind: "dropped", title: "Pages without text" },
      { id: "chunks", at: [3, 1], kind: "stored", title: "Stored chunks" },
    ],
    flows: [
      { from: "file", to: "open", what: pages },
      { from: "open", to: "ingest", what: toRead },
      { from: "ingest", to: "cut", what: counted(pieces, "piece") },
      { from: "ingest", to: "left", what: counted(left, "page") },
      { from: "cut", to: "chunks", what: "chunks" },
    ],
  };
}

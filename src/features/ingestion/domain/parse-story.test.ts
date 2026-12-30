import { expect, test, vi } from "vitest";
import { batchMessages } from "@/features/ingestion/ai/page-units";
import { parseStory } from "@/features/ingestion/domain/parse-story";
import { recordedCall } from "@/lib/ai/recorded-call";
import type { Json } from "@/lib/supabase/database.types";

vi.mock("server-only", () => ({}));

const page = (pageNumber: number) => ({
  pageNumber,
  image: new Uint8Array(),
  mediaType: "image/png",
  text: `Text of page ${pageNumber}\nPage 99 of the book`,
});
const call = (id: string, pages: number[], answer: object | null) =>
  recordedCall(
    { id, task: "ingest", failure: null },
    {
      request: {
        outputSchema: {},
        messages: batchMessages("Script", pages.map(page), null) as never,
      },
      response:
        answer &&
        ({
          steps: [
            { content: [{ type: "text", text: JSON.stringify(answer) }] },
          ],
        } as Json),
    },
  );

test("a parse is told with the pages of each call", () => {
  const story = parseStory(
    [
      { type: "parse_started", data: { pages: 8, toRead: 7, overlays: [3] } },
      {
        type: "pages_read",
        data: {
          pages: [
            { page: 1, units: 2 },
            { page: 2, skipped: "titles" },
          ],
        },
      },
      { type: "parse_finished", data: {} },
    ],
    [call("c1", [1, 2], { units: [{}, {}] }), call("c2", [4], null)],
  );
  expect(story.steps.map(({ gave }) => gave)).toEqual([
    "7 pages to read of 8 pages",
    "2 pieces from 1 page",
    "the chunks",
  ]);
  expect(story.steps[1]!.calls).toEqual([
    { id: "c1", about: "p. 1–2", gave: "2 pieces", reused: false },
    { id: "c2", about: "p. 4", gave: "nothing usable", reused: false },
  ]);
  expect(story.flows).toContainEqual({
    from: "ingest",
    to: "left",
    what: "2 pages",
  });
});

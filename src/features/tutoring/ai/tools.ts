import "server-only";
import { tool } from "ai";
import { z } from "zod";

/** Without `execute`: the workflow runs the tools, each call in its own step. */
export const pythonTool = {
  python: tool({
    description:
      "Runs Python 3 with numpy and sympy. No files, no network, 20 seconds. Only what you print() comes back.",
    inputSchema: z.object({ code: z.string() }),
  }),
};

export const materialTools = {
  open: tool({
    description:
      "Shows pages of a document with all their passages and ids, at most eight pages at once.",
    inputSchema: z.object({
      document: z.string().describe("Its id, such as D2"),
      from: z.number().int(),
      to: z.number().int(),
    }),
  }),
  search: tool({
    description:
      "Finds passages by their words, in all material. Use the words the material would use.",
    inputSchema: z.object({ words: z.string() }),
  }),
};

import { describe, expect, it } from "vitest";

import {
  type Agent,
  lastMessage,
  parseBackgroundId,
  waitForDone,
} from "./session";

const agent = (status: string, state?: string): Agent => ({
  id: "127a4c26",
  sessionId: "127a4c26-4818",
  kind: "background",
  status,
  state,
});

/** A fake `claude agents --json --all` that answers each poll in turn. */
function fake(...polls: Agent[][]) {
  let calls = 0;
  const log: string[] = [];
  return {
    log,
    sleeps: () => calls - 1,
    poll: {
      list: () => polls[Math.min(calls++, polls.length - 1)] ?? [],
      sleep: () => Promise.resolve(),
      log: (line: string) => log.push(line),
      intervalMs: 0,
    },
  };
}

describe("parseBackgroundId", () => {
  it("reads the id that claude --bg prints", () => {
    expect(
      parseBackgroundId(
        "Starting background service…\nbackgrounded · 127a4c26\n  claude agents",
      ),
    ).toBe("127a4c26");
    expect(parseBackgroundId("Error: not logged in")).toBeUndefined();
  });
});

describe("waitForDone", () => {
  it("keeps polling while the session works or waits, and returns once it is idle and done", async () => {
    const other = { ...agent("idle", "done"), id: "ffffffff" };
    const f = fake(
      [other, agent("busy", "working")],
      [agent("busy", "working")],
      [agent("idle", "blocked")],
      [agent("busy", "working")],
      [agent("idle", "done")],
    );
    await expect(waitForDone("127a4c26", f.poll)).resolves.toMatchObject({
      state: "done",
    });
    expect(f.sleeps()).toBe(4);
    expect(f.log).toEqual([
      "session 127a4c26: busy/working",
      "session 127a4c26: idle/blocked",
      "session 127a4c26: busy/working",
      "session 127a4c26: idle/done",
    ]);
  });

  it("fails when the session crashed or left the list", async () => {
    await expect(
      waitForDone("127a4c26", fake([agent("idle", "crashed")]).poll),
    ).rejects.toThrow(/ended crashed; claude attach 127a4c26/);
    await expect(waitForDone("127a4c26", fake([]).poll)).rejects.toThrow(
      /not in claude agents/,
    );
  });
});

describe("lastMessage", () => {
  it("joins the text blocks of the last main-thread assistant message", () => {
    const lines = [
      {
        type: "assistant",
        message: { id: "m1", content: [{ type: "text", text: "early" }] },
      },
      {
        type: "assistant",
        message: {
          id: "m2",
          content: [{ type: "text", text: "PR #500 opened." }],
        },
      },
      {
        type: "assistant",
        message: {
          id: "m2",
          content: [{ type: "text", text: "Proposals 1-3." }],
        },
      },
      {
        type: "assistant",
        isSidechain: true,
        message: { id: "s", content: [{ type: "text", text: "agent" }] },
      },
      {
        type: "assistant",
        message: { id: "m3", content: [{ type: "tool_use" }] },
      },
      { type: "system", subtype: "turn_duration" },
    ].map((l) => JSON.stringify(l));
    expect(lastMessage(`${lines.join("\n")}\nnot json\n`)).toBe(
      "PR #500 opened.\nProposals 1-3.",
    );
  });
});

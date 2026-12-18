import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { BriefWithMessages } from "@/features/brief/types";
import { Brief } from "./brief";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock("@/features/usage/server/actions", () => ({
  refreshDailyLimitStatus: vi.fn(() => new Promise(() => {})),
}));

const COURSE = "aaaaaaaa-c000-4000-8000-000000000001";

const brief: BriefWithMessages = {
  courseId: COURSE,
  messages: [
    {
      id: "aaaaaaaa-0000-4000-8000-000000000001",
      role: "assistant",
      parts: [{ type: "text", text: "When is your exam?" }],
    },
  ],
  fields: {
    examDate: null,
    goal: null,
    openBook: null,
    formulaSheet: null,
    calculator: null,
    similarity: null,
    goalShare: null,
    scopeConfirmed: false,
  },
  notes: null,
  notesUpdatedAt: null,
  excludedMaterials: [],
  foundExams: [],
  examScopes: [],
  reservedExams: null,
};

/** A reply stream as the handler sends it for a reply with no text. */
function emptyReply() {
  const chunks = [
    { type: "start", messageId: "aaaaaaaa-0000-4000-8000-000000000002" },
    { type: "start-step" },
    { type: "finish-step" },
    { type: "finish" },
  ];
  const body = [...chunks.map((c) => `data: ${JSON.stringify(c)}`), "[DONE]"]
    .map((line) => `${line}\n\n`)
    .join("");
  return new Response(body, {
    headers: {
      "content-type": "text/event-stream",
      "x-vercel-ai-ui-message-stream": "v1",
    },
  });
}

afterEach(() => vi.unstubAllGlobals());

test("an empty reply says so and offers Retry", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(emptyReply()));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  render(
    <TooltipProvider>
      <Brief
        brief={brief}
        dailyLimit={{ level: "ok", resetsAt: "2026-12-08T00:00:00Z" }}
      />
    </TooltipProvider>,
  );

  fireEvent.change(screen.getByRole("textbox", { name: "Message" }), {
    target: { value: "In March." },
  });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
  });

  expect(
    await screen.findByText("The AI sent no answer. Try again."),
  ).toBeTruthy();
  expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
});

test("after a reload, a Student message without a reply says so, and Retry answers it", async () => {
  const fetchMock = vi.fn().mockResolvedValue(emptyReply());
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  const asked: BriefWithMessages = {
    ...brief,
    messages: [
      ...brief.messages,
      {
        id: "aaaaaaaa-0000-4000-8000-000000000003",
        role: "user",
        parts: [{ type: "text", text: "In March." }],
      },
    ],
  };
  render(
    <TooltipProvider>
      <Brief
        brief={asked}
        dailyLimit={{ level: "ok", resetsAt: "2026-12-08T00:00:00Z" }}
      />
    </TooltipProvider>,
  );

  expect(screen.getByText("The AI sent no answer. Try again.")).toBeTruthy();
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  });

  const body = JSON.parse(fetchMock.mock.calls[0]![1].body as string) as {
    message: { id: string };
  };
  expect(body.message.id).toBe("aaaaaaaa-0000-4000-8000-000000000003");
});

import { render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import type { ChatUIMessage } from "@/features/chat/types";
import { AiReply } from "./chat-message";

vi.mock("server-only", () => ({}));
vi.mock("workflow/api", () => ({ start: vi.fn() }));
vi.mock("workflow", () => ({ FatalError: Error, RetryableError: Error }));

const message: ChatUIMessage = {
  id: "m1",
  role: "assistant",
  parts: [{ type: "text", text: "Let's start." }],
  metadata: {
    modelId: "some/model",
    usage: {
      inputTokens: 10,
      cachedInputTokens: 0,
      outputTokens: 5,
      costUsd: 0.01,
      estimated: false,
    },
  },
};

function reply(showDetails: boolean) {
  render(
    <AiReply
      message={message}
      streaming={false}
      inProgress={false}
      arrived={false}
      showDetails={showDetails}
      problemFlags={{}}
      answering={{
        states: new Map(),
        disabled: false,
        onSubmit: vi.fn(),
        onMove: vi.fn(),
      }}
    />,
  );
}

test("a Student sees no reply footer", () => {
  reply(false);
  expect(screen.getByText("Let's start.")).toBeTruthy();
  expect(screen.queryByTestId("reply-footer")).toBeNull();
});

test("a developer sees the reply footer with model and cost", () => {
  reply(true);
  expect(screen.getByTestId("reply-footer").textContent).toContain(
    "some/model",
  );
});

import { render } from "@testing-library/react";
import { StrictMode, useEffect } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { expect, test, vi } from "vitest";
import type { ChatWithMessages } from "@/features/chat/types";

const sent = vi.fn();
const stopped = vi.fn();

// As the real hook: unmounting stops its Chat and aborts what it sent, which
// Strict Mode does once in development between the two effect runs.
vi.mock("@ai-sdk/react", () => ({
  useChat: () => {
    useEffect(() => () => stopped(), []);
    return {
      messages: [],
      sendMessage: (message: unknown) => {
        sent(message, stopped.mock.calls.length);
        return Promise.resolve();
      },
      regenerate: vi.fn(),
      stop: vi.fn(),
      setMessages: vi.fn(),
      status: "ready",
      error: undefined,
      clearError: vi.fn(),
    };
  },
}));
vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/",
}));
vi.mock("workflow/api", () => ({ start: vi.fn() }));
vi.mock("workflow", () => ({
  FatalError: class extends Error {},
  RetryableError: class extends Error {},
  getWritable: vi.fn(),
  sleep: vi.fn(),
}));
vi.mock("@/features/chat/server/actions", () => ({}));

window.matchMedia = (query: string) =>
  ({
    matches: true,
    media: query,
    addEventListener() {},
    removeEventListener() {},
  }) as unknown as MediaQueryList;

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const { Chat } = await import("./chat");

const chat: ChatWithMessages = {
  id: "bbbbbbbb-c000-4000-8000-000000000001",
  courseId: "aaaaaaaa-c000-4000-8000-000000000001",
  title: null,
  messages: [],
  ended: false,
  problemFlags: {},
};

test("a new Chat's first message is sent once under Strict Mode, after its simulated unmount", async () => {
  render(
    <StrictMode>
      <TooltipProvider>
        <Chat
          chat={chat}
          isNew
          materials={[]}
          ownerId="u"
          initialMessage="Let's start."
          dailyLimit={{ level: "ok" } as never}
          showDetails={false}
        />
      </TooltipProvider>
    </StrictMode>,
  );

  await vi.waitFor(() => expect(sent).toHaveBeenCalledTimes(1));
  // Sent once, after the simulated unmount stopped the Chat (stop count 1),
  // so nothing aborts it.
  expect(sent).toHaveBeenCalledWith(
    { parts: [{ type: "text", text: "Let's start." }] },
    1,
  );
});

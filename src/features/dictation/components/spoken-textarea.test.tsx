import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { beforeEach, expect, test, vi } from "vitest";
import { SpokenTextarea } from "./spoken-textarea";

class FakeRecorder {
  static isTypeSupported = (type: string) => type.startsWith("audio/webm");
  static said = "x";
  state = "inactive";
  mimeType = "audio/webm;codecs=opus";
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  constructor(public stream: MediaStream) {}
  start() {
    this.state = "recording";
  }
  stop() {
    this.state = "inactive";
    this.ondataavailable?.({ data: new Blob([FakeRecorder.said]) });
    this.onstop?.();
  }
}
const microphone = { stop: vi.fn() };
const getUserMedia = vi.fn();
const fetched = vi.fn<typeof fetch>();

beforeEach(() => {
  FakeRecorder.said = "x";
  microphone.stop.mockReset();
  getUserMedia.mockReset().mockResolvedValue({ getTracks: () => [microphone] });
  fetched.mockReset();
  vi.stubGlobal("MediaRecorder", FakeRecorder);
  vi.stubGlobal("fetch", fetched);
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia },
  });
  return () => vi.unstubAllGlobals();
});

const busy = vi.fn();
function Field({ text = "" }: { text?: string }) {
  const [value, setValue] = useState(text);
  return (
    <SpokenTextarea
      courseId="c1"
      aria-label="Answer"
      value={value}
      onText={setValue}
      onBusyChange={busy}
    />
  );
}
const field = () => screen.getByRole<HTMLTextAreaElement>("textbox");
const press = (name: string) =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });
async function speak() {
  await press("Speak instead");
  await press("Stop and write it down");
}

test("what is said lands at the cursor, and nothing is sent meanwhile", async () => {
  let answer: (response: Response) => void = vi.fn();
  fetched.mockReturnValue(new Promise((resolve) => (answer = resolve)));
  render(<Field text="First. Last." />);
  field().setSelectionRange(6, 6);
  await speak();
  expect(busy).toHaveBeenLastCalledWith(true);
  expect(microphone.stop).toHaveBeenCalled();
  await act(async () => answer(Response.json({ text: "Second." })));
  expect(field()).toHaveValue("First. Second. Last.");
  expect(busy).toHaveBeenLastCalledWith(false);
  expect(fetched).toHaveBeenCalledExactlyOnceWith(
    "/api/dictation?course=c1",
    expect.objectContaining({ method: "POST" }),
  );
});

test("a recording that could not be written down is kept for another try", async () => {
  fetched.mockResolvedValueOnce(new Response("oops", { status: 502 }));
  render(<Field />);
  await speak();
  expect(screen.getByRole("alert")).toHaveTextContent(
    "Your words could not be written down.",
  );
  fetched.mockResolvedValueOnce(Response.json({ text: "All of it." }));
  await press("Try again");
  expect(field()).toHaveValue("All of it.");
  expect(getUserMedia).toHaveBeenCalledOnce();
  expect(screen.queryByRole("alert")).toBeNull();
});

test("says why when the limit is reached, nothing was heard or the microphone is closed", async () => {
  render(<Field />);
  fetched.mockResolvedValueOnce(
    new Response("Daily limit reached.", { status: 429 }),
  );
  await speak();
  expect(screen.getByRole("alert")).toHaveTextContent("Daily limit reached.");
  fetched.mockResolvedValueOnce(Response.json({ text: "" }));
  await speak();
  expect(screen.getByRole("alert")).toHaveTextContent("Nothing was heard");
  getUserMedia.mockRejectedValueOnce(new Error("denied"));
  await press("Speak instead");
  expect(screen.getByRole("alert")).toHaveTextContent("Allow it and try again");
  expect(screen.getByRole("button", { name: "Speak instead" })).toBeEnabled();
});

test("leaving the page switches the microphone off and sends nothing", async () => {
  const { unmount } = render(<Field />);
  await press("Speak instead");
  unmount();
  expect(microphone.stop).toHaveBeenCalled();
  expect(fetched).not.toHaveBeenCalled();
});

test("without a way to record it is a plain field", () => {
  vi.stubGlobal("MediaRecorder", undefined);
  render(<Field />);
  expect(screen.queryByRole("button")).toBeNull();
  fireEvent.change(field(), { target: { value: "Typed" } });
  expect(field()).toHaveValue("Typed");
});

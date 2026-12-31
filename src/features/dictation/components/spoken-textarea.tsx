"use client";

import { MicIcon, SquareIcon } from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentProps,
} from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { insertAt } from "@/features/dictation/domain/insert-at";
import {
  DICTATION_BITS_PER_SECOND,
  MAX_DICTATION_SECONDS,
} from "@/features/dictation/domain/limits";
import { cn } from "@/lib/utils";

/** Opus in a container that the server can turn into Ogg. */
const FORMATS = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus"];
const recordingFormat = () =>
  typeof MediaRecorder === "undefined" || !navigator.mediaDevices
    ? undefined
    : FORMATS.find((format) => MediaRecorder.isTypeSupported(format));
const noSubscription = () => () => {};

const NOTHING_HEARD = "Nothing was heard. Check your microphone and try again.";
const ACCESS_NEEDED =
  "Your browser doesn't let this page use the microphone. Allow it and try again.";
const FAILED = "Your words could not be written down.";

const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/** "starting" waits for the browser to give access to the microphone. */
type Phase = "idle" | "starting" | "recording" | "writing";

/**
 * A text field that the Student can also speak into. What they say is written
 * at the cursor once they stop, and nothing is sent by itself, so they can
 * correct it. Where the browser can't record, it is a plain field.
 */
export function SpokenTextarea({
  courseId,
  value,
  onText,
  onBusyChange,
  className,
  disabled,
  ...props
}: Omit<ComponentProps<typeof Textarea>, "value" | "onChange" | "ref"> & {
  /** The Course that the cost counts for. */
  courseId?: string;
  value: string;
  onText: (text: string) => void;
  /** Says when words are on their way into the field, so that nothing is
   * sent without them. */
  onBusyChange?: (busy: boolean) => void;
}) {
  const canRecord = useSyncExternalStore(
    noSubscription,
    () => recordingFormat() !== undefined,
    () => false,
  );
  const [phase, setPhase] = useState<Phase>("idle");
  const [seconds, setSeconds] = useState(0);
  const [failure, setFailure] = useState<string | null>(null);
  // Kept until it is written down: nobody wants to say it all again.
  const [unwritten, setUnwritten] = useState<Blob | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const isThere = useRef(false);
  /** What the page passed last, for words that arrive later. */
  const latest = useRef({ value, onText, onBusyChange });
  const caretAfter = useRef<number | null>(null);
  useEffect(() => {
    latest.current = { value, onText, onBusyChange };
    if (caretAfter.current === null) return;
    // Without focus, so that a phone's keyboard stays closed.
    field.current?.setSelectionRange(caretAfter.current, caretAfter.current);
    caretAfter.current = null;
  });

  const isBusy = phase !== "idle";
  useEffect(() => {
    if (!isBusy) return;
    latest.current.onBusyChange?.(true);
    return () => latest.current.onBusyChange?.(false);
  }, [isBusy]);

  useEffect(() => {
    if (phase !== "recording") return;
    const startedAt = Date.now();
    const timer = setInterval(() => {
      const elapsed = Math.floor((Date.now() - startedAt) / 1000);
      setSeconds(elapsed);
      if (elapsed >= MAX_DICTATION_SECONDS) recorder.current?.stop();
    }, 500);
    return () => clearInterval(timer);
  }, [phase]);

  // Leaving the page switches the microphone off.
  useEffect(() => {
    isThere.current = true;
    return () => {
      isThere.current = false;
      const active = recorder.current;
      if (!active) return;
      active.onstop = null;
      if (active.state !== "inactive") active.stop();
      release(active.stream);
    };
  }, []);

  async function write(recording: Blob) {
    setPhase("writing");
    setFailure(null);
    setUnwritten(recording);
    try {
      const response = await fetch(
        `/api/dictation${courseId ? `?course=${courseId}` : ""}`,
        {
          method: "POST",
          headers: { "Content-Type": recording.type },
          body: recording,
        },
      );
      if (!response.ok) {
        setFailure(response.status < 500 ? await response.text() : FAILED);
        return;
      }
      const { text } = (await response.json()) as { text: string };
      setUnwritten(null);
      if (!text) {
        setFailure(NOTHING_HEARD);
        return;
      }
      const { value: before, onText: change } = latest.current;
      const { selectionStart, selectionEnd } = field.current ?? {};
      const written = insertAt(
        before,
        selectionStart ?? before.length,
        selectionEnd ?? before.length,
        text,
      );
      caretAfter.current = written.caret;
      change(written.text);
    } catch {
      setFailure(FAILED);
    } finally {
      setPhase("idle");
    }
  }

  async function start() {
    setPhase("starting");
    setFailure(null);
    setUnwritten(null);
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setFailure(ACCESS_NEEDED);
      setPhase("idle");
      return;
    }
    if (!isThere.current) return release(stream);
    const next = new MediaRecorder(stream, {
      mimeType: recordingFormat(),
      audioBitsPerSecond: DICTATION_BITS_PER_SECOND,
    });
    const pieces: Blob[] = [];
    next.ondataavailable = ({ data }) => {
      if (data.size > 0) pieces.push(data);
    };
    next.onstop = () => {
      release(stream);
      recorder.current = null;
      if (pieces.length > 0) {
        void write(new Blob(pieces, { type: next.mimeType }));
        return;
      }
      setFailure(NOTHING_HEARD);
      setPhase("idle");
    };
    recorder.current = next;
    next.start();
    setSeconds(0);
    setPhase("recording");
  }

  return (
    <div className="flex w-full flex-col gap-1">
      <div className="relative">
        <Textarea
          {...props}
          ref={field}
          className={cn(canRecord && "pr-11", className)}
          disabled={disabled}
          value={value}
          onChange={(event) => onText(event.target.value)}
        />
        {canRecord && (
          <div className="absolute right-1 bottom-1">
            {phase === "recording" ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                aria-label="Stop and write it down"
                title="Stop and write it down"
                onClick={() => recorder.current?.stop()}
              >
                <SquareIcon className="fill-current text-destructive" />
                <span className="tabular-nums">{clock(seconds)}</span>
              </Button>
            ) : (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={
                  phase === "writing" ? "Writing it down" : "Speak instead"
                }
                title="Speak instead"
                className="text-muted-foreground"
                disabled={disabled || isBusy}
                onClick={() => void start()}
              >
                {isBusy ? <Spinner /> : <MicIcon />}
              </Button>
            )}
          </div>
        )}
      </div>
      {failure && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-2 text-sm text-destructive"
        >
          {failure}
          {unwritten && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void write(unwritten)}
            >
              Try again
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function release(stream: MediaStream) {
  for (const track of stream.getTracks()) track.stop();
}

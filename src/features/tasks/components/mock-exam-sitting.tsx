"use client";

import { XIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Markdown } from "@/components/markdown";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { MaterialPicture } from "@/features/courses";
import { PhotoField } from "@/features/tasks/components/photo-field";
import { usePhotos } from "@/features/tasks/hooks/use-photos";
import { MOST_PHOTOS } from "@/features/tasks/domain/photo-size";
import { handInExam, saveAnswer } from "@/features/tasks/server/actions";
import type { MockExamRunPage } from "@/features/tasks/server/exam-page";

/** An answer is saved this long after its last change. */
const SAVE_MS = 1000;

type Flush = () => Promise<void>;

/** The time left as `h:mm:ss`, set against the server's clock. */
function useTimeLeft(endsAt: string, serverNow: string) {
  const [offset] = useState(() => Date.parse(serverNow) - Date.now());
  const [left, setLeft] = useState(
    () => Date.parse(endsAt) - Date.parse(serverNow),
  );
  useEffect(() => {
    const tick = () => setLeft(Date.parse(endsAt) - (Date.now() + offset));
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [endsAt, offset]);
  return left;
}

function clock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${Math.floor(total / 3600)}:${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`;
}

/**
 * The sitting: the clock, the aids and every task as printed with room for
 * typing or photos, no help. Answers are saved as they are written; at zero
 * the exam is handed in.
 */
export function MockExamSitting({
  courseId,
  run,
}: {
  courseId: string;
  run: MockExamRunPage;
}) {
  const router = useRouter();
  const flushers = useRef(new Map<string, Flush>());
  const [confirming, setConfirming] = useState(false);
  const [handing, setHanding] = useState(false);
  const left = useTimeLeft(run.endsAt!, run.now);
  const over = left <= 0;

  const handIn = async () => {
    setHanding(true);
    await Promise.all([...flushers.current.values()].map((flush) => flush()));
    await handInExam({ courseId, runId: run.id });
    router.refresh();
  };
  const handInRef = useRef(handIn);
  useEffect(() => {
    handInRef.current = handIn;
  });
  useEffect(() => {
    if (over) void handInRef.current();
  }, [over]);

  return (
    <>
      <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b bg-background py-2">
        <div>
          <p
            role="timer"
            aria-label="Time left"
            className="text-2xl font-semibold tabular-nums"
          >
            {clock(left)}
          </p>
          <p className="text-xs text-muted-foreground">Aids: {run.aids}</p>
        </div>
        {confirming ? (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            Hand in now? Nothing can be changed afterwards.
            <Button disabled={handing} onClick={() => void handIn()}>
              Yes, hand in
            </Button>
            <Button variant="outline" onClick={() => setConfirming(false)}>
              Keep working
            </Button>
          </div>
        ) : (
          <Button disabled={handing} onClick={() => setConfirming(true)}>
            Hand in
          </Button>
        )}
      </div>
      {run.tasks.map((task, index) => (
        <section
          key={task.id}
          aria-label={`Task ${index + 1}`}
          className="flex flex-col gap-3 rounded-md border p-4"
        >
          <h2 className="text-sm font-semibold">Task {index + 1}</h2>
          <article className="text-sm">
            <Markdown>{task.statement}</Markdown>
          </article>
          {task.pictures.map((picture) => (
            <div
              key={`${picture.materialId}-${picture.page}-${picture.description}`}
              className="max-w-xl"
            >
              <MaterialPicture
                materialId={picture.materialId}
                page={picture.page}
                box={picture.box}
                description={picture.description}
              />
            </div>
          ))}
          <AnswerField
            courseId={courseId}
            runId={run.id}
            owner={run.owner}
            task={task}
            number={index + 1}
            locked={over || handing}
            register={(flush) => flushers.current.set(task.id, flush)}
          />
        </section>
      ))}
    </>
  );
}

/** One task's answer, saved a second after the last change. */
function AnswerField({
  courseId,
  runId,
  owner,
  task,
  number,
  locked,
  register,
}: {
  courseId: string;
  runId: string;
  owner: string;
  task: MockExamRunPage["tasks"][number];
  number: number;
  locked: boolean;
  register: (flush: Flush) => void;
}) {
  const router = useRouter();
  const [text, setText] = useState(task.text ?? "");
  const [kept, setKept] = useState(task.photos);
  const photos = usePhotos(owner, courseId);
  const [status, setStatus] = useState<string | null>(null);
  const paths = [...kept.map((p) => p.path), ...photos.paths];
  const key = JSON.stringify([text, paths]);
  const savedKey = useRef(
    JSON.stringify([task.text ?? "", task.photos.map((p) => p.path)]),
  );
  const pending = useRef<Flush | null>(null);

  useEffect(() => {
    if (key === savedKey.current) return;
    const save = async () => {
      pending.current = null;
      savedKey.current = key;
      const [saved, savedPaths] = JSON.parse(key) as [string, string[]];
      const result = await saveAnswer({
        courseId,
        runId,
        taskId: task.id,
        text: saved,
        photos: savedPaths,
      });
      setStatus(result.ok ? "Saved" : result.message);
      if (!result.ok) router.refresh();
    };
    pending.current = save;
    const timer = setTimeout(() => void save(), SAVE_MS);
    return () => clearTimeout(timer);
  }, [key, courseId, runId, task.id, router]);

  useEffect(() => {
    register(async () => {
      await pending.current?.();
    });
  });

  return (
    <div className="flex flex-col gap-2">
      <Textarea
        aria-label={`Answer to task ${number}`}
        rows={5}
        disabled={locked}
        value={text}
        placeholder="Type your answer, or add photos of your work"
        onChange={(event) => setText(event.target.value)}
      />
      <div className="flex flex-wrap gap-2">
        {kept.map((photo) => (
          <div key={photo.path} className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element -- a signed link to the Student's own photo. */}
            <img
              src={photo.url}
              alt="Your photo"
              className="size-24 rounded-md border object-cover"
            />
            <button
              type="button"
              aria-label="Remove the photo"
              className="absolute -top-2 -right-2 rounded-full border bg-background p-0.5"
              onClick={() =>
                setKept((all) => all.filter((p) => p.path !== photo.path))
              }
            >
              <XIcon className="size-3" />
            </button>
          </div>
        ))}
      </div>
      <PhotoField
        photos={photos}
        disabled={locked || kept.length + photos.items.length >= MOST_PHOTOS}
        phone={false}
      />
      <p role="status" className="text-xs text-muted-foreground">
        {status}
      </p>
    </div>
  );
}

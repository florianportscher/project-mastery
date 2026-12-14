"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { mockExamRunPath } from "@/features/tasks/domain/exam-paths";
import { prepareExam } from "@/features/tasks/server/actions";
import type { getMockExamList } from "@/features/tasks/server/exam-page";

type Listing = NonNullable<Awaited<ReturnType<typeof getMockExamList>>>;

const DEFAULT_MINUTES = 90;

/**
 * The old exams to sit as a Mock exam, those kept unseen first, with the
 * minutes and Prepare. A run that isn't handed in yet is linked on top.
 */
export function MockExamList({
  courseId,
  exams,
  results,
  open,
}: { courseId: string } & Listing) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [chosen, setChosen] = useState<string | null>(exams[0]?.id ?? null);
  const [minutes, setMinutes] = useState(String(DEFAULT_MINUTES));
  const [message, setMessage] = useState<string | null>(null);
  const running = open?.started ?? false;
  const count = Number(minutes);
  const valid = Number.isInteger(count) && count >= 5 && count <= 300;

  if (exams.length === 0)
    return (
      <Page>
        <p className="text-sm text-muted-foreground">
          A Mock exam needs an old exam. Add one in Materials and say in the
          Brief that it is an old exam.
        </p>
        <PastResults courseId={courseId} results={results} />
      </Page>
    );

  const prepare = () =>
    startTransition(async () => {
      setMessage(null);
      if (!chosen) return;
      const result = await prepareExam({
        courseId,
        examId: chosen,
        minutes: count,
      });
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      router.push(mockExamRunPath(courseId, result.data.runId));
    });

  return (
    <Page>
      {open && (
        <p className="rounded-md border bg-muted/40 p-3 text-sm">
          {running
            ? "A Mock exam is running."
            : "A Mock exam is prepared or in preparation."}{" "}
          <Link
            className="font-medium underline"
            href={mockExamRunPath(courseId, open.id)}
          >
            Open it
          </Link>
          {!running && " Preparing another one replaces it."}
        </p>
      )}
      <fieldset className="flex flex-col gap-2" disabled={running || pending}>
        <legend className="mb-1 text-sm font-semibold">Old exams</legend>
        {exams.map((exam) => (
          <label
            key={exam.id}
            className="flex cursor-pointer items-start gap-3 rounded-md border p-3 text-sm has-checked:border-primary"
          >
            <input
              type="radio"
              name="exam"
              className="mt-1"
              checked={chosen === exam.id}
              onChange={() => setChosen(exam.id)}
            />
            <span className="flex flex-col">
              <span className="font-medium">{exam.name}</span>
              <span className="text-muted-foreground">
                {exam.unseen
                  ? "Kept unseen"
                  : `${exam.solved} of ${exam.exercises} tasks solved already`}
                {exam.seen && " · you sat it once"}
              </span>
            </span>
          </label>
        ))}
        <label className="mt-2 flex items-center gap-2 text-sm">
          Minutes
          <Input
            type="number"
            min={5}
            max={300}
            className="w-24"
            value={minutes}
            onChange={(event) => setMinutes(event.target.value)}
          />
        </label>
      </fieldset>
      <div className="flex items-center gap-3">
        <Button
          disabled={running || pending || !chosen || !valid}
          onClick={prepare}
        >
          Prepare
        </Button>
        <span className="text-sm text-muted-foreground">
          Preparing takes a few minutes. You can leave meanwhile.
        </span>
      </div>
      {message && (
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
      )}
      <PastResults courseId={courseId} results={results} />
    </Page>
  );
}

function Page({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 px-4 py-6">
      <h1 className="text-lg font-semibold">Mock exam</h1>
      <p className="text-sm text-muted-foreground">
        Sit an old exam on time and without help. The feedback comes after you
        hand in.
      </p>
      {children}
    </div>
  );
}

const DATE = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeZone: "UTC",
});

/** The handed-in runs, newest first, each linking to its result. */
function PastResults({
  courseId,
  results,
}: { courseId: string } & Pick<Listing, "results">) {
  if (results.length === 0) return null;
  return (
    <section aria-label="Earlier results" className="flex flex-col gap-2">
      <h2 className="text-sm font-semibold">Earlier results</h2>
      <ul className="flex flex-col gap-1 text-sm">
        {results.map((result) => (
          <li key={result.id}>
            <Link
              className="underline"
              href={mockExamRunPath(courseId, result.id)}
            >
              {result.examName}
            </Link>
            <span className="text-muted-foreground">
              {" "}
              · {DATE.format(new Date(result.handedInAt))}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

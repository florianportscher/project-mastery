"use client";

import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Failure } from "@/features/tutoring/components/failure";
import { useAction } from "@/features/tutoring/hooks/use-action";
import {
  prepareCourse,
  waitForFiles,
} from "@/features/tutoring/server/actions";

/** Starts the preparation before its countdown is over, or stops that. */
export function StartButtons({
  courseId,
  href,
}: {
  courseId: string;
  /** Where to upload more files, when that is another page. */
  href?: string;
}) {
  const { run, pending, error } = useAction();
  const router = useRouter();
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={pending}
          onClick={() => run(() => prepareCourse({ courseId }))}
        >
          {pending && <Spinner />}
          Start now
        </Button>
        <Button
          variant="outline"
          disabled={pending}
          onClick={() =>
            run(async () => {
              const result = await waitForFiles({ courseId });
              if (result.ok && href) router.push(href);
              return result;
            })
          }
        >
          Wait, more files are coming
        </Button>
      </div>
      <Failure message={error} />
    </div>
  );
}

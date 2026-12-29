"use client";

import { DatabaseIcon } from "lucide-react";
import { useState } from "react";
import { ConfirmDeleteDialog } from "@/components/confirm-delete-dialog";
import { EmptyState } from "@/components/empty-state";
import { PageFrame } from "@/components/page-frame";
import { Button } from "@/components/ui/button";
import { BackLink } from "@/features/developer/components/back-link";
import {
  CLEAR_TEXT,
  CLEARABLE,
  hasStored,
  type Clearable,
} from "@/features/developer/domain/clearing";
import { clearCourseData } from "@/features/developer/server/actions";
import type { CourseData } from "@/features/developer/types";
import { DEVELOPER_PATH } from "@/lib/developer-paths";

/** Deletes what the app stored for a Course, step by step, to run it again. */
export function ClearView({ courses }: { courses: CourseData[] }) {
  return (
    <PageFrame
      variant="wide"
      eyebrow={<BackLink href={DEVELOPER_PATH} label="Developer view" />}
      title="Clear data"
      description="Takes one of your courses back to an earlier step, so that you can run it again. The files you uploaded always stay."
    >
      {courses.length === 0 && (
        <EmptyState
          icon={<DatabaseIcon />}
          title="No courses yet"
          description="Create a course first. What the app stores for it can be cleared here."
        />
      )}
      {courses.map((course) => (
        <CourseSection key={course.id} course={course} />
      ))}
    </PageFrame>
  );
}

function CourseSection({
  course: { id, name, stored },
}: {
  course: CourseData;
}) {
  const [asked, setAsked] = useState<Clearable>("plan");
  const [open, setOpen] = useState(false);
  return (
    <section aria-label={name} className="flex flex-col gap-3">
      <h2 className="font-medium break-words">{name}</h2>
      <ul className="flex flex-col divide-y rounded-xl border bg-card">
        {CLEARABLE.map((what) => {
          const { title, description } = CLEAR_TEXT[what];
          const isThere = hasStored(what, stored);
          return (
            <li
              key={what}
              className="flex flex-col items-start gap-3 px-4 py-3 sm:flex-row sm:items-center"
            >
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-sm font-medium">{title}</span>
                <span className="text-sm text-muted-foreground">
                  {description}
                </span>
              </div>
              <Button
                variant="outline"
                size="sm"
                disabled={!isThere}
                aria-label={`Clear: ${title}`}
                onClick={() => {
                  setAsked(what);
                  setOpen(true);
                }}
              >
                {isThere ? "Clear" : "Nothing stored"}
              </Button>
            </li>
          );
        })}
      </ul>
      <ConfirmDeleteDialog
        open={open}
        onOpenChange={setOpen}
        title={`Clear “${CLEAR_TEXT[asked].title}”?`}
        description={`In “${name}”: ${CLEAR_TEXT[asked].description} This cannot be undone.`}
        onConfirm={() => clearCourseData({ courseId: id, what: asked })}
      />
    </section>
  );
}
